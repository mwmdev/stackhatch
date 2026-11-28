import type { ReactNode } from "react";
import { PublicBar, PublicFooter } from "./PublicChrome";

export type PublicPageShellProps = {
  /** The page title (h1), set as a condensed page title over a 2 px ink rule. */
  title: ReactNode;
  /** One quiet line under the title, such as an effective date. */
  description?: ReactNode;
  /** Optional left index column (260 px sticky on desktop, wrapping row below 1024 px). */
  index?: ReactNode;
  children: ReactNode;
  className?: string;
};

/**
 * Help, privacy and terms: the public ink bar, an optional sticky 260 px index
 * column beside a 720 px reading column, and the ink footer strip.
 */
export default function PublicPageShell({
  children,
  className,
  description,
  index,
  title,
}: PublicPageShellProps) {
  return (
    <div className={["public-shell", className].filter(Boolean).join(" ")}>
      <PublicBar />
      <main
        id="main"
        tabIndex={-1}
        className={`public-shell__main ${index ? "public-shell__main--indexed" : ""}`}
      >
        <header className="public-shell__heading">
          <h1 className="public-shell__title">{title}</h1>
          {description ? <div className="public-shell__description">{description}</div> : null}
        </header>
        {index ? <div className="public-shell__index">{index}</div> : null}
        <div className="public-shell__content">{children}</div>
      </main>
      <PublicFooter />
    </div>
  );
}
