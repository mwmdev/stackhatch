"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { parseGitHubRepoReference } from "@/lib/github-analyzer";
import { setPickedRepository } from "@/lib/local-source/folder-session";
import { buildProjectStartPath } from "@/lib/project-start";
import styles from "./landing.module.css";

const CLOSING_ERROR_ID = "closing-repo-error";

/**
 * Balanced action column for the closing band: paste a repository right at the
 * bottom of the page, or jump straight to the New map chooser or Privacy policy.
 */
export default function ClosingStart() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get("repo");
    const reference = parseGitHubRepoReference(typeof value === "string" ? value : "");
    if (!reference) {
      setError("Enter owner/repo or a github.com repository link.");
      return;
    }
    setError(null);
    setPickedRepository(reference.shorthand);
    router.push(buildProjectStartPath("repository", { repository: reference.shorthand }));
  };

  return (
    <div className={styles.closingActions}>
      <form noValidate onSubmit={submit} className={styles.repo}>
        <label htmlFor="closing-repo" className="sr-only">
          Repository to map
        </label>
        <div className={styles.repoRow}>
          <input
            id="closing-repo"
            name="repo"
            type="text"
            inputMode="url"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder="owner/repo or GitHub link"
            className={`field-input ${styles.repoInput} ${styles.closingRepoInput}`}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? CLOSING_ERROR_ID : undefined}
            onChange={() => setError(null)}
          />
          <button type="submit" className="btn btn--primary btn--lg">
            Map repository
          </button>
        </div>
        {error ? (
          <p id={CLOSING_ERROR_ID} className="field-error" role="alert">
            {error}
          </p>
        ) : null}
      </form>
      <div className={styles.closingLinks}>
        <Link href="/project/new" className="btn">
          Start a map
        </Link>
        <Link href="/privacy" className={styles.altStart}>
          Read the privacy boundary
        </Link>
      </div>
    </div>
  );
}
