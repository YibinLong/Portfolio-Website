# Yibin's blog

[www.yibin.ca](https://www.yibin.ca) is a static Astro site. All three workflows edit files in `src/content/blog/`. Pull the latest changes before switching from the CMS to a local editor.

## VS Code

1. Open the repository, run `npm ci` once, then start `npm run dev`.
2. In a second terminal, run `npm run new:post "My New Post"` or open an existing Markdown or MDX file.
3. The generator sets **`published: true`**. Set it to `false` before committing unfinished work. Edit the summary and write below the second `---`.
4. Check the preview, then commit and push the article and any images.

## Obsidian

Open `src/content/blog/` as a vault. Git ignores its `.obsidian/` settings. Edit a Markdown file or create `YYYY-MM-DD-my-new-post.md` using the template below. Use standard Markdown links and images instead of wikilinks or vault embeds. Keep unrelated notes outside this folder because Astro validates every post.

Preview, commit and push from the repository root as above. Use VS Code for MDX components.

## Hosted Pages CMS

1. Sign in to [Pages CMS](https://app.pagescms.org/) with GitHub. If prompted, grant its GitHub App access to `YibinLong/Portfolio-Website` and select `main`.
2. Open **Blog posts** and create or edit a Markdown post. New entries default to unpublished. Fill in the title, description and publication date, then write in the visual editor or switch to Source.
3. Insert images in the body or choose a social sharing image. Uploads go to `public/uploads/` and use URLs such as `/uploads/photo.jpg`. The social image affects link previews only.
4. Save to commit through GitHub. To publish, enable **Published** and keep **Draft override** off.

## Drafts, URLs and verification

```markdown
---
title: 'My New Post'
description: 'One sentence about the post.'
pubDate: 'Nov 19 2025'
published: false
---

Write here.
```

Optional fields are `updatedDate` (same format), `heroImage`, and `draft`. Only `published: true` with no active draft override goes live. Publication dates control sorting, not scheduling. **This repository is public.** Anyone can read committed drafts on GitHub. Files in `public/` are served even if only a draft references them.

- Run `npm run dev` and open [the blog index](http://localhost:4321/blog/) to find every draft. RSS always lists published posts only.
- The date prefix is stripped, so `2025-11-19-my-new-post.md` becomes `/blog/my-new-post/`. Keep filenames stable when editing titles. Use unique slugs even across different dates.
- Run `npm run build`. Check `dist/blog/`, `dist/rss.xml` and `dist/sitemap-0.xml` for published content only. The homepage lists the five newest published posts.

Based on Astro's blog starter and the [Bear Blog](https://github.com/HermanMartinus/bearblog/) theme.
