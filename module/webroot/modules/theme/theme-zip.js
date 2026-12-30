// Pure-JS standard ZIP packager & unpacker for Ace5fix WebUI themes (zero dependencies).
(function (global) {
    'use strict';

    var CRC_TABLE = (function () {
        var t = new Uint32Array(256);
        for (var n = 0; n < 256; n++) {
            var c = n;
            for (var k = 0; k < 8; k++) {
                c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
            }
            t[n] = c >>> 0;
        }
        return t;
    })();

    function crc32(bytes) {
        var c = 0xffffffff;
        for (var i = 0; i < bytes.length; i++) {
            c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
        }
        return (c ^ 0xffffffff) >>> 0;
    }

    var textEnc = new TextEncoder();
    var textDec = new TextDecoder('utf-8', { fatal: false });

    function u16(view, off) { return view.getUint16(off, true); }
    function u32(view, off) { return view.getUint32(off, true); }
    function w16(view, off, val) { view.setUint16(off, val & 0xffff, true); }
    function w32(view, off, val) { view.setUint32(off, val >>> 0, true); }

    function dosTimeDate(date) {
        var d = date || new Date();
        var time = ((d.getHours() & 0x1f) << 11) | ((d.getMinutes() & 0x3f) << 5) | ((d.getSeconds() >> 1) & 0x1f);
        var year = Math.max(1980, d.getFullYear()) - 1980;
        var dt = ((year & 0x7f) << 9) | (((d.getMonth() + 1) & 0x0f) << 5) | (d.getDate() & 0x1f);
        return { time: time, date: dt };
    }

    async function toUint8Array(data) {
        if (data instanceof Uint8Array) return data;
        if (data instanceof ArrayBuffer) return new Uint8Array(data);
        if (typeof data === 'string') return textEnc.encode(data);
        if (data && typeof data.arrayBuffer === 'function') {
            return new Uint8Array(await data.arrayBuffer());
        }
        return new Uint8Array(0);
    }

    /**
     * Builds a standard ZIP Blob (STORE method 0) from [{ name, data }].
     */
    async function packZip(entries) {
        var localParts = [];
        var centralParts = [];
        var offset = 0;
        var td = dosTimeDate(new Date());

        for (var i = 0; i < entries.length; i++) {
            var entry = entries[i];
            var cleanName = String(entry.name || '').replace(/^\/+/, '');
            if (!cleanName) continue;
            var nameBytes = textEnc.encode(cleanName);
            var payload = await toUint8Array(entry.data);
            var sum = crc32(payload);
            var size = payload.length;

            // Local file header (30 bytes + name)
            var lh = new Uint8Array(30 + nameBytes.length);
            var lv = new DataView(lh.buffer);
            w32(lv, 0, 0x04034b50);
            w16(lv, 4, 20);
            w16(lv, 6, 0x0800); // UTF-8 filename flag
            w16(lv, 8, 0); // method STORE
            w16(lv, 10, td.time);
            w16(lv, 12, td.date);
            w32(lv, 14, sum);
            w32(lv, 18, size);
            w32(lv, 22, size);
            w16(lv, 26, nameBytes.length);
            w16(lv, 28, 0);
            lh.set(nameBytes, 30);

            localParts.push(lh, payload);

            // Central directory header (46 bytes + name)
            var ch = new Uint8Array(46 + nameBytes.length);
            var cv = new DataView(ch.buffer);
            w32(cv, 0, 0x02014b50);
            w16(cv, 4, 20);
            w16(cv, 6, 20);
            w16(cv, 8, 0x0800);
            w16(cv, 10, 0);
            w16(cv, 12, td.time);
            w16(cv, 14, td.date);
            w32(cv, 16, sum);
            w32(cv, 20, size);
            w32(cv, 24, size);
            w16(cv, 28, nameBytes.length);
            w16(cv, 30, 0);
            w16(cv, 32, 0);
            w16(cv, 34, 0);
            w16(cv, 36, 0);
            w32(cv, 38, 0);
            w32(cv, 42, offset);
            ch.set(nameBytes, 46);

            centralParts.push(ch);
            offset += lh.length + payload.length;
        }

        var centralSize = 0;
        for (var j = 0; j < centralParts.length; j++) centralSize += centralParts[j].length;

        var eocd = new Uint8Array(22);
        var ev = new DataView(eocd.buffer);
        w32(ev, 0, 0x06054b50);
        w16(ev, 4, 0);
        w16(ev, 6, 0);
        w16(ev, 8, centralParts.length);
        w16(ev, 10, centralParts.length);
        w32(ev, 12, centralSize);
        w32(ev, 16, offset);
        w16(ev, 20, 0);

        return new Blob(localParts.concat(centralParts, [eocd]), { type: 'application/zip' });
    }

    async function inflateRaw(bytes) {
        if (typeof DecompressionStream !== 'function') {
            throw new Error('Deflate decompression is not supported in this WebView');
        }
        var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        var buf = await new Response(stream).arrayBuffer();
        return new Uint8Array(buf);
    }

    /**
     * Unpacks a standard ZIP (STORE & DEFLATE) into { [path]: Uint8Array }.
     */
    async function unpackZip(input) {
        var bytes = await toUint8Array(input);
        if (bytes.length < 22) throw new Error('Invalid ZIP file (too small)');
        var view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

        var eocdOff = -1;
        var minOff = Math.max(0, bytes.length - 65558);
        for (var pos = bytes.length - 22; pos >= minOff; pos--) {
            if (u32(view, pos) === 0x06054b50) {
                eocdOff = pos;
                break;
            }
        }
        if (eocdOff < 0) throw new Error('ZIP End of Central Directory not found');

        var cdCount = u16(view, eocdOff + 10);
        var cdOffset = u32(view, eocdOff + 16);
        var files = Object.create(null);

        var ptr = cdOffset;
        for (var idx = 0; idx < cdCount; idx++) {
            if (ptr + 46 > bytes.length || u32(view, ptr) !== 0x02014b50) {
                throw new Error('Corrupt ZIP central directory');
            }
            var method = u16(view, ptr + 10);
            var compSize = u32(view, ptr + 20);
            var uncompSize = u32(view, ptr + 24);
            var nameLen = u16(view, ptr + 28);
            var extraLen = u16(view, ptr + 30);
            var commentLen = u16(view, ptr + 32);
            var localOff = u32(view, ptr + 42);

            var nameBytes = bytes.subarray(ptr + 46, ptr + 46 + nameLen);
            var name = textDec.decode(nameBytes).replace(/\\/g, '/').replace(/^\/+/, '');
            ptr += 46 + nameLen + extraLen + commentLen;

            if (!name || name.endsWith('/') || name.indexOf('..') !== -1) continue;
            if (localOff + 30 > bytes.length || u32(view, localOff) !== 0x04034b50) {
                throw new Error('Corrupt ZIP local header: ' + name);
            }

            var lNameLen = u16(view, localOff + 26);
            var lExtraLen = u16(view, localOff + 28);
            var dataStart = localOff + 30 + lNameLen + lExtraLen;
            var rawSlice = bytes.subarray(dataStart, dataStart + compSize);

            var content;
            if (method === 0) {
                content = new Uint8Array(rawSlice);
            } else if (method === 8) {
                content = await inflateRaw(rawSlice);
            } else {
                throw new Error('Unsupported ZIP compression method ' + method + ' for ' + name);
            }

            if (uncompSize && content.length !== uncompSize) {
                throw new Error('Size mismatch for ZIP entry: ' + name);
            }
            files[name] = content;
        }
        return files;
    }

    global.AceThemeZip = {
        packZip: packZip,
        unpackZip: unpackZip,
        crc32: crc32
    };
})(window);
