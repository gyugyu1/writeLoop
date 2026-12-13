import type { Metadata } from "next";
import Link from "next/link";
import { PRIVACY_COLLECTION_DOCUMENT } from "../../lib/public-legal-documents";
import styles from "../privacy-policy/privacy-policy.module.css";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: PRIVACY_COLLECTION_DOCUMENT.title,
  description: PRIVACY_COLLECTION_DOCUMENT.subtitle,
  alternates: {
    canonical: "/privacy-collection"
  }
};

export default function PrivacyCollectionPage() {
  return (
    <main className={styles.page}>
      <div className={styles.shell}>
        <section className={styles.hero}>
          <p className={styles.eyebrow}>WriteLoop Policy</p>
          <h1 className={styles.title}>{PRIVACY_COLLECTION_DOCUMENT.title}</h1>
          <p className={styles.subtitle}>{PRIVACY_COLLECTION_DOCUMENT.subtitle}</p>
          <div className={styles.metaRow}>
            <span className={styles.metaChip}>시행일 {PRIVACY_COLLECTION_DOCUMENT.effectiveDate}</span>
          </div>
        </section>

        <article className={styles.documentCard}>
          {PRIVACY_COLLECTION_DOCUMENT.sections.map((section) => (
            <section key={section.title} className={styles.section}>
              <h2 className={styles.sectionTitle}>{section.title}</h2>

              {section.paragraphs?.map((paragraph) => (
                <p key={paragraph} className={styles.paragraph}>
                  {paragraph}
                </p>
              ))}

              {section.bullets ? (
                <ul className={styles.bulletList}>
                  {section.bullets.map((bullet) => (
                    <li key={bullet} className={styles.bulletItem}>
                      {bullet}
                    </li>
                  ))}
                </ul>
              ) : null}
            </section>
          ))}
        </article>

        <div className={styles.footerNote}>
          <div className={styles.footerLinks}>
            <Link href="/privacy-policy" className={styles.homeLink}>
              개인정보처리방침
            </Link>
            <Link href="/" className={styles.homeLink}>
              writeLoop 홈으로
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
