import { getCollection, type CollectionEntry } from 'astro:content';

function isPublished({ data }: CollectionEntry<'blog'>) {
	return data.published === true && !data.draft;
}

export async function getPosts(includeDrafts = false) {
	const posts = await getCollection('blog');
	const visible = posts.filter(isPublished);
	if (import.meta.env.DEV && includeDrafts) {
		visible.push(...posts.filter((post) => !isPublished(post)));
	}

	// Published URLs take priority when sample drafts share a slug.
	const slugs = new Set<string>();
	return visible.map((post) => {
		let slug = post.id.replace(/^\d{4}-\d{2}-\d{2}-/, '');
		if (slugs.has(slug)) {
			if (isPublished(post)) throw new Error('Duplicate published slug: ' + slug);
			slug = 'preview/' + post.id;
		}
		slugs.add(slug);
		return { post, slug };
	}).sort((a, b) => b.post.data.pubDate.valueOf() - a.post.data.pubDate.valueOf());
}
