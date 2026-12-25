import { stripAntaraBoilerplate } from '@/lib/gnews';
import type { ArticleContent } from '@/lib/types';
import { cn } from '@/lib/utils';

interface ArticleBodyProps {
  content: ArticleContent[];
  className?: string;
}

function splitSentences(text: string): string[] {
  const parts = text.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g);
  return parts ? parts.map((part) => part.trim()).filter(Boolean) : [text];
}

function isKeySentence(sentence: string): boolean {
  return /\d/.test(sentence) && sentence.length >= 40;
}

export function ArticleBody({ content, className }: ArticleBodyProps) {
  // Pembersih akhir saat render: blok yang hanya berisi footer ANTARA dibuang
  // agar tidak ada elemen kosong yang memicu pergeseran tata letak.
  const blocks = content
    .map((block) =>
      block.type === 'image'
        ? block
        : { ...block, text: stripAntaraBoilerplate(block.text ?? '') },
    )
    .filter((block) => block.type === 'image' || (block.text ?? '').length > 0);
  let highlightBudget = 2;
  let leadHandled = false;

  return (
    <div className={cn('prose-kabarloka space-y-6 break-words', className)}>
      {blocks.map((block, idx) => {
        switch (block.type) {
          case 'heading':
            return (
              <h2 key={idx} className="font-serif text-2xl font-bold text-ink leading-snug tracking-tight">
                {block.text}
              </h2>
            );
          case 'paragraph': {
            const sentences = splitSentences(block.text ?? '');
            const isFirstParagraph =
              idx === 0 || blocks.slice(0, idx).every((b) => b.type !== 'paragraph');

            return (
              <p key={idx} className="text-[1.0625rem] leading-[1.82] text-ink-soft">
                {sentences.map((sentence, sIdx) => {
                  const isLead = isFirstParagraph && sIdx === 0 && !leadHandled;
                  if (isLead) leadHandled = true;

                  const canHighlight =
                    !isLead && highlightBudget > 0 && isKeySentence(sentence);
                  if (canHighlight) highlightBudget -= 1;

                  if (isLead) {
                    return (
                      <strong key={sIdx} className="font-semibold text-ink">
                        {sentence}{' '}
                      </strong>
                    );
                  }

                  if (canHighlight) {
                    return (
                      <mark
                        key={sIdx}
                        className="rounded-sm bg-brand/10 px-0.5 text-inherit"
                      >
                        {sentence}{' '}
                      </mark>
                    );
                  }

                  return <span key={sIdx}>{sentence} </span>;
                })}
              </p>
            );
          }
          case 'quote':
            return (
              <blockquote
                key={idx}
                className="relative border-l-[3px] border-brand bg-surface-dim pl-6 pr-4 py-4 rounded-r-xl"
              >
                <p className="font-serif text-xl font-semibold italic text-ink leading-snug">
                  &ldquo;{block.text}&rdquo;
                </p>
              </blockquote>
            );
          case 'image':
            return (
              <figure key={idx} className="space-y-2.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={block.imageUrl}
                  alt={block.imageAlt ?? ''}
                  className="w-full rounded-xl bg-muted shadow-card"
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                />
                {block.caption && (
                  <figcaption className="text-center text-xs text-muted-warm">
                    {block.caption}
                  </figcaption>
                )}
              </figure>
            );
          default:
            return null;
        }
      })}
    </div>
  );
}
