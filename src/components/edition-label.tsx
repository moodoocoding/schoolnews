import styles from "@/styles/gallery.module.css";

import { formatPublicationDate } from "./presentation";

type EditionLabelProps = {
  label: "최신 글" | "아티클";
  publicationDateKst: string;
};

export function EditionLabel({ label, publicationDateKst }: EditionLabelProps) {
  return (
    <div className={styles.editionLabel}>
      <span>{label}</span>
      <span aria-hidden="true">/</span>
      <time dateTime={publicationDateKst} aria-label={formatPublicationDate(publicationDateKst)}>
        {publicationDateKst.replaceAll("-", ".")}
      </time>
    </div>
  );
}
