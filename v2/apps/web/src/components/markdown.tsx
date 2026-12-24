import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

/**
 * Text Claude wrote. HTML in it stays text, and pictures are left out: a picture's address could tell another
 * site who reads this page.
 */
export function Prose({ children }: { children: string }) {
  return (
    <div className="prose">
      <Markdown
        remarkPlugins={[remarkGfm]}
        disallowedElements={['img']}
        components={{
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noreferrer nofollow">
              {children}
            </a>
          ),
        }}
      >
        {children}
      </Markdown>
    </div>
  );
}
