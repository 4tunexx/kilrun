import { notFound } from 'next/navigation';

/** Developer-only animation studio: not served from a production build. */
export default function AnimTestLayout({ children }: { children: React.ReactNode }) {
  if (process.env.NODE_ENV === 'production') notFound();
  return <>{children}</>;
}
