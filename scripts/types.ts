export interface PostInput {
    fileName: string;
    raw: string;
}

export interface FrontMatter {
    format: 'toml' | 'yaml';
    data: string;
    body: string;
}
