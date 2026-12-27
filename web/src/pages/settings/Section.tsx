import type { ReactNode } from 'react';

interface Props {
  title: string;
  description: string;
  children: ReactNode;
}

export const Section = ({ title, description, children }: Props) => (
  <section>
    <div>
      <h2>{title}</h2>
      <p>{description}</p>
    </div>
    <div>{children}</div>
  </section>
);
