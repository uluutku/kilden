import type { ReactNode } from 'react';

interface Props {
  title: string;
  text: string;
  link: string;
  children: ReactNode;
}

/** Says that there is nothing here. The children are the label of a link that leads on. */
export const EmptyState = ({ title, text, link, children }: Props) => (
  <div className="empty-state">
    <h2>{title}</h2>
    <p>{text}</p>
    <a className="button" href={link}>
      {children}
    </a>
  </div>
);
