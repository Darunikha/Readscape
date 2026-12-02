import { Fragment } from 'react';
import { Link } from 'react-router';
import { cn } from '../../lib/utils';

export const authorPath = (name) => `/author/${encodeURIComponent(name)}`;

/** Author names that open each author's page. Falls back to plain text when there's no name. */
export default function AuthorLinks({ authors = [], max = 3, empty = 'Unknown author', className }) {
  const names = authors.slice(0, max);
  if (!names.length) return <>{empty}</>;
  return names.map((name, i) => (
    <Fragment key={name}>
      {i > 0 && ', '}
      <Link to={authorPath(name)} className={cn('underline-offset-2 decoration-cocoa/30 hover:text-cocoa hover:underline', className)} title={`About ${name}`}>{name}</Link>
    </Fragment>
  ));
}
