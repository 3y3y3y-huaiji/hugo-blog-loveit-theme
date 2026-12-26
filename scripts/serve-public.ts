// 本地 E2E 用的静态服务器：直接服务 Hugo 构建产物 public/，尽量贴近 Cloudflare Pages 的行为。

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

import { ROOT } from './root.js';

const PUBLIC_DIR = path.join(ROOT, 'public');
const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 4173);

const MIME_TYPES: Record<string, string> = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.xml': 'application/xml; charset=utf-8',
    '.xsl': 'application/xml; charset=utf-8',
    '.webmanifest': 'application/manifest+json; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.woff2': 'font/woff2',
    '.ico': 'image/x-icon',
};

/** 递归索引 publicDir 内所有真实文件（仅从文件系统构建白名单，阻断请求路径污染）。 */
function buildFileIndex(rootDir: string): Map<string, string> {
    const index = new Map<string, string>();
    const resolvedRoot = path.resolve(rootDir);
    if (!fs.existsSync(resolvedRoot)) {
        return index;
    }

    const walk = (currentDir: string, relPrefix: string): void => {
        for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
            const fullPath = path.join(currentDir, entry.name);
            const relPosix = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
            if (entry.isDirectory()) {
                walk(fullPath, relPosix);
            } else if (entry.isFile()) {
                index.set(relPosix, fullPath);
            }
        }
    };

    walk(resolvedRoot, '');
    return index;
}

function lookupInIndex(pathname: string, index: Map<string, string>): string | null {
    let decoded: string;
    try {
        decoded = decodeURIComponent(pathname.split('?')[0]);
    } catch {
        return null;
    }

    const normalized = path.posix.normalize(decoded);
    if (normalized.includes('..')) {
        return null;
    }

    const rel = normalized.replace(/^\/+|\/+$/g, '');
    const candidates =
        rel === '' || decoded.endsWith('/')
            ? [rel ? `${rel}/index.html` : 'index.html']
            : [rel, `${rel}.html`, `${rel}/index.html`];

    for (const candidate of candidates) {
        const hit = index.get(candidate);
        if (hit) {
            return hit;
        }
    }
    return null;
}

export function resolveFile(pathname: string, publicDir: string = PUBLIC_DIR): string | null {
    return lookupInIndex(pathname, buildFileIndex(publicDir));
}

function sendFile(response: http.ServerResponse, filePath: string, statusCode = 200): void {
    const ext = path.extname(filePath).toLowerCase();
    response.writeHead(statusCode, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'no-store',
    });
    response.end(fs.readFileSync(filePath));
}

export function createPublicServer(publicDir: string = PUBLIC_DIR): http.Server {
    const fileIndex = buildFileIndex(publicDir);
    const notFoundPage = fileIndex.get('404.html') ?? null;

    return http.createServer((request, response) => {
        if (request.method !== 'GET' && request.method !== 'HEAD') {
            response.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
            response.end('Method Not Allowed');
            return;
        }

        const filePath = lookupInIndex(request.url || '/', fileIndex);
        if (filePath) {
            if (request.method === 'HEAD') {
                const ext = path.extname(filePath).toLowerCase();
                response.writeHead(200, {
                    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
                    'Cache-Control': 'no-store',
                });
                response.end();
                return;
            }
            sendFile(response, filePath);
            return;
        }

        if (notFoundPage) {
            if (request.method === 'HEAD') {
                response.writeHead(404, {
                    'Content-Type': 'text/html; charset=utf-8',
                    'Cache-Control': 'no-store',
                });
                response.end();
                return;
            }
            sendFile(response, notFoundPage, 404);
            return;
        }

        response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        response.end('Not Found');
    });
}

if (require.main === module) {
    const server = createPublicServer(PUBLIC_DIR);
    server.listen(PORT, HOST, () => {
        console.log(`Serving ${PUBLIC_DIR} at http://${HOST}:${PORT}`);
    });

    for (const signal of ['SIGINT', 'SIGTERM'] as const) {
        process.on(signal, () => {
            server.close(() => process.exit(0));
        });
    }
}
