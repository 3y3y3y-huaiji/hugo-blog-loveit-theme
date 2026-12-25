import assert from 'node:assert/strict';
import test from 'node:test';
import { mergePapers, normalizePaperEntry, type PaperEntry } from './sync-papers';

const sampleExisting: PaperEntry = {
    slug: '2026-12-minimally-noncyclic-carmichael',
    aixiv_id: '2612.07860',
    title: 'Minimally Non-Cyclic Carmichael Numbers',
    short_title: '2026-12: Minimally Non-Cyclic Carmichael Numbers (v6)',
    category: 'math.NT',
    version: 6,
    listed: true,
    zenodo_doi: '10.5281/zenodo.25579596',
    license: 'CC-BY-4.0',
    aixiv_url: 'https://aixiv.online/abs/2612.07860',
    source_url:
        'https://github.com/androidpoeple-research-bot/aixiv-research/tree/main/papers/2026-12-minimally-noncyclic-carmichael',
    repo: 'https://github.com/androidpoeple-research-bot/aixiv-research',
};

test('normalizePaperEntry 跳过缺少 aixiv_id 的草稿条目', () => {
    const result = normalizePaperEntry('2026-12-draft-paper', {
        title: 'Unpublished Draft',
        category: 'math.CO',
    });
    assert.equal(result, null);
});

test('normalizePaperEntry 在上游省略 version 时保留本地较高版本号', () => {
    const result = normalizePaperEntry(
        sampleExisting.slug,
        {
            aixiv_id: '2612.07860',
            title: sampleExisting.title,
            category: 'math.NT',
            zenodo_doi: '10.5281/zenodo.25579596',
        },
        sampleExisting,
    );
    assert.ok(result);
    assert.equal(result.version, 6);
    assert.equal(result.zenodo_doi, '10.5281/zenodo.25579596');
});

test('normalizePaperEntry 自动吸收新铸造的 Zenodo Concept DOI 且不回退旧 DOI', () => {
    const pending: PaperEntry = { ...sampleExisting, slug: '2026-12-new', aixiv_id: '2612.10260', zenodo_doi: null };
    const updated = normalizePaperEntry(
        pending.slug,
        {
            aixiv_id: '2612.10260',
            title: 'Exact ar*(8) = 37',
            zenodo_doi: '10.5281/zenodo.25999999',
        },
        pending,
    );
    assert.ok(updated);
    assert.equal(updated.zenodo_doi, '10.5281/zenodo.25999999');

    const preserved = normalizePaperEntry(
        sampleExisting.slug,
        {
            aixiv_id: '2612.07860',
            title: sampleExisting.title,
            zenodo_doi: null,
        },
        sampleExisting,
    );
    assert.ok(preserved);
    assert.equal(preserved.zenodo_doi, '10.5281/zenodo.25579596');
});

test('mergePapers 按 aixiv_id 降序稳定合并新旧条目并保持幂等', () => {
    const merged = mergePapers(
        [sampleExisting],
        [
            {
                slug: '2026-12-upstar-octal-spa',
                meta: {
                    aixiv_id: '2612.10639',
                    title: 'Up-Star Three-State One-Counter SPA',
                    categories: ['math.CO'],
                },
            },
            {
                slug: '2026-12-unpublished-draft',
                meta: { title: 'Should Be Skipped' },
            },
        ],
    );

    assert.equal(merged.length, 2);
    assert.equal(merged[0].aixiv_id, '2612.10639');
    assert.equal(merged[0].category, 'math.CO');
    assert.equal(merged[0].zenodo_doi, null);
    assert.equal(merged[1].aixiv_id, '2612.07860');
    assert.equal(merged[1].version, 6);

    const again = mergePapers(merged, []);
    assert.deepEqual(again, merged);
});
