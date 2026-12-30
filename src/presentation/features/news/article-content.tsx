/* eslint-disable @next/next/no-img-element -- Editorial images load directly without arbitrary server-side URL fetching. */
import { articleBlocks, safeArticleLink, type ArticleBlock } from "@/core/domain/news/content";

const headingStyles = {
  h2: "pt-4 text-2xl font-bold tracking-tight text-foreground sm:text-[1.75rem]",
  h3: "pt-3 text-xl font-semibold text-foreground",
  h4: "pt-3 text-lg font-semibold text-foreground",
  h5: "pt-3 text-base font-semibold text-foreground",
  h6: "pt-3 text-base font-semibold text-muted",
};
const imageSizes = { small: "max-w-sm", medium: "max-w-xl", full: "max-w-full" };

function Inline({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*\n]+\*\*|(?<!\*)\*[^*\s][^*\n]*\*(?!\*)|\[[^\]\n]+\]\(https:\/\/[^\s)]+\))/g);
  return parts.map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={index} className="font-semibold text-foreground">{part.slice(2, -2)}</strong>;
    if (part.length > 2 && part.startsWith("*") && part.endsWith("*")) return <em key={index}>{part.slice(1, -1)}</em>;
    const link = /^\[([^\]]+)\]\((.+)\)$/.exec(part);
    if (link && safeArticleLink(link[2])) return <a key={index} href={link[2]} rel="noopener noreferrer" className="text-accent-2 underline underline-offset-4">{link[1]}</a>;
    return part;
  });
}

export function sectionId(index: number) {
  return `section-${index + 1}`;
}

export function ArticleContent(props: { body: string } | { blocks: ArticleBlock[] }) {
  const blocks = "blocks" in props ? props.blocks : articleBlocks(props.body);
  return <div className="space-y-5 text-[1.0625rem] leading-[1.82] wrap-anywhere text-foreground/90 sm:text-lg">{blocks.map((block, index) => {
    switch (block.kind) {
      case "heading": {
        const Heading = block.level === 6 ? "h6" : block.level === 5 ? "h5" : block.level === 4 ? "h4" : block.level === 3 ? "h3" : "h2";
        return <Heading key={index} id={sectionId(index)} className={`scroll-mt-32 leading-snug text-pretty ${headingStyles[Heading]}`}><Inline text={block.text} /></Heading>;
      }
      case "image": return <figure key={index} className={`mx-auto w-full ${imageSizes[block.size]}`}>
        <img src={block.url} alt={block.alt} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="mx-auto block h-auto max-w-full rounded-xl border border-border" />
      </figure>;
      case "list": return <ul key={index} className="list-disc space-y-2 pl-6 marker:text-accent-2">{block.items.map((item, row) => <li key={row}><Inline text={item} /></li>)}</ul>;
      case "quote": return <blockquote key={index} className="rounded-r-xl border-l-4 border-accent bg-accent/5 px-5 py-4 text-lg leading-relaxed text-foreground italic sm:text-xl"><Inline text={block.text} /></blockquote>;
      case "paragraph": return <p key={index} className="whitespace-pre-line"><Inline text={block.text} /></p>;
    }
  })}</div>;
}
