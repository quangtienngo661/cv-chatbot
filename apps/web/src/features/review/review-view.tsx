import type { Review } from '@cvf/shared';
import { Markdown } from '../../components/ui/markdown';
import { ExportActions } from './export-actions';
import { Rewrite } from './rewrite';

function Points({ title, points }: { title: string; points: Review['strengths'] }) {
  return (
    <div className="card">
      <h2>{title}</h2>
      <dl>
        {points.map((point, i) => (
          <div key={i}>
            <dt>
              <Markdown text={point.title} />
            </dt>
            <dd>
              <Markdown text={point.detail} />
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function ReviewView({ review }: { review: Review }) {
  return (
    <section className="review" aria-label="CV review">
      <div className="verdict">
        <h2>Verdict</h2>
        <Markdown text={review.verdict} />
      </div>
      <div className="pair">
        <Points title="Strengths" points={review.strengths} />
        <Points title="What to fix" points={review.fixes} />
      </div>
      <div className="card">
        <h2>Rewritten bullets</h2>
        {review.rewrites.map((rewrite, i) => (
          <Rewrite key={i} rewrite={rewrite} />
        ))}
      </div>
      <ExportActions review={review} />
    </section>
  );
}
