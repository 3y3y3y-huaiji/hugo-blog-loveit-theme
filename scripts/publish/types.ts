export type PublishChannel = 'wechat' | 'zhihu';

export interface PostMeta {
    title: string;
    date: string;
    description: string;
    author: string;
    draft: boolean;
    tags: string[];
    categories: string[];
    channels: PublishChannel[];
    cover?: string;
    canonicalNote: boolean;
}

export interface ParsedPost {
    slug: string;
    sourcePath: string;
    canonicalUrl: string;
    meta: PostMeta;
    body: string;
}

export interface FootnoteLink {
    index: number;
    label: string;
    url: string;
}

export interface WeChatCompileResult {
    slug: string;
    title: string;
    digest: string;
    author: string;
    canonicalUrl: string;
    html: string;
    footnotes: FootnoteLink[];
    imageUrls: string[];
}

export interface ZhihuCompileResult {
    slug: string;
    title: string;
    canonicalUrl: string;
    markdown: string;
    imageUrls: string[];
}
