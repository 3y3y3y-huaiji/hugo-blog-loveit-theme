import type { WeChatCompileResult } from './types.js';

/**
 * 微信公众号草稿箱 API 客户端（仅推送至草稿箱，绝不自动群发）：
 * - 需要 WECHAT_APP_ID、WECHAT_APP_SECRET（以及可选 WECHAT_THUMB_MEDIA_ID 作为封面图素材 ID）；
 * - 支持通过 WECHAT_API_BASE 指定固定 IP 代理网关，默认直连 https://api.weixin.qq.com。
 */

export interface WeChatDraftArticle {
    title: string;
    author: string;
    digest: string;
    content: string;
    content_source_url: string;
    thumb_media_id?: string;
    need_open_comment: number;
    only_fans_can_comment: number;
}

export interface WeChatDraftPayload {
    articles: [WeChatDraftArticle];
}

export const buildWeChatDraftPayload = (compiled: WeChatCompileResult, thumbMediaId?: string): WeChatDraftPayload => {
    const article: WeChatDraftArticle = {
        title: compiled.title.slice(0, 64),
        author: compiled.author.slice(0, 16),
        digest: compiled.digest.slice(0, 120),
        content: compiled.html,
        content_source_url: compiled.canonicalUrl,
        need_open_comment: 1,
        only_fans_can_comment: 0,
    };
    if (thumbMediaId && thumbMediaId.trim().length > 0) {
        article.thumb_media_id = thumbMediaId.trim();
    }
    return { articles: [article] };
};

export interface WeChatPushOptions {
    appId: string;
    appSecret: string;
    thumbMediaId?: string;
    apiBase?: string;
    dryRun?: boolean;
}

interface WeChatTokenResponse {
    access_token?: string;
    errcode?: number;
    errmsg?: string;
}

interface WeChatDraftResponse {
    media_id?: string;
    errcode?: number;
    errmsg?: string;
}

export const pushWeChatDraft = async (
    compiled: WeChatCompileResult,
    options: WeChatPushOptions,
): Promise<{ dryRun: boolean; mediaId?: string; payload: WeChatDraftPayload }> => {
    const payload = buildWeChatDraftPayload(compiled, options.thumbMediaId);
    if (options.dryRun) {
        return { dryRun: true, payload };
    }

    if (!options.appId || !options.appSecret) {
        throw new Error(
            '缺少 WECHAT_APP_ID 或 WECHAT_APP_SECRET，无法调用微信公众号草稿箱 API（可先用 --dry-run 校验）。',
        );
    }

    const base = (options.apiBase || 'https://api.weixin.qq.com').replace(/\/+$/, '');
    const tokenUrl = `${base}/cgi-bin/token?grant_type=client_credential&appid=${encodeURIComponent(options.appId)}&secret=${encodeURIComponent(options.appSecret)}`;
    const tokenRes = await fetch(tokenUrl);
    if (!tokenRes.ok) {
        throw new Error(`获取微信 access_token 失败 (HTTP ${tokenRes.status})`);
    }
    const tokenData = (await tokenRes.json()) as WeChatTokenResponse;
    if (!tokenData.access_token) {
        throw new Error(`获取微信 access_token 失败: ${tokenData.errcode ?? 'unknown'} ${tokenData.errmsg ?? ''}`);
    }

    const draftUrl = `${base}/cgi-bin/draft/add?access_token=${encodeURIComponent(tokenData.access_token)}`;
    const draftRes = await fetch(draftUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify(payload),
    });
    if (!draftRes.ok) {
        throw new Error(`推送微信草稿箱失败 (HTTP ${draftRes.status})`);
    }
    const draftData = (await draftRes.json()) as WeChatDraftResponse;
    if (!draftData.media_id) {
        throw new Error(`推送微信草稿箱失败: ${draftData.errcode ?? 'unknown'} ${draftData.errmsg ?? ''}`);
    }

    return { dryRun: false, mediaId: draftData.media_id, payload };
};
