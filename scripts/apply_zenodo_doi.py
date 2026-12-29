"""Atomically inject a minted Zenodo DOI across GitHub docs, UI citations, and submission files."""

import argparse
import os
import re

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))


def main() -> int:
    parser = argparse.ArgumentParser(description="Inject minted Zenodo DOI into ChronoLCA files.")
    parser.add_argument("--doi", required=True, help="Zenodo DOI, e.g. 10.5281/zenodo.1234567")
    args = parser.parse_args()
    doi = args.doi.strip()
    if not re.match(r"^10\.\d{4,9}/\S+$", doi):
        raise ValueError(f"Invalid DOI format: {doi}")
    doi_url = f"https://doi.org/{doi}"

    # 1. CITATION.cff
    cff_path = os.path.join(ROOT, "CITATION.cff")
    cff = open(cff_path, encoding="utf-8").read()
    if "doi:" in cff:
        cff = re.sub(r'^doi:.*$', f'doi: "{doi}"', cff, flags=re.MULTILINE)
    else:
        cff = cff.replace('version: "1.0.0"', f'doi: "{doi}"\nversion: "1.0.0"')
    open(cff_path, "w", encoding="utf-8").write(cff)

    # 2. README.md
    readme_path = os.path.join(ROOT, "README.md")
    readme = open(readme_path, encoding="utf-8").read()
    badge = f"[![DOI](https://zenodo.org/badge/DOI/{doi}.svg)]({doi_url})"
    if "zenodo.org/badge/DOI" not in readme:
        readme = readme.replace("# ChronoLCA", f"# ChronoLCA\n\n{badge}", 1)
    if doi not in readme:
        readme = readme.replace(
            "El99Link Research and Technologies LTD, Kumasi, Ghana.",
            f"El99Link Research and Technologies LTD, Kumasi, Ghana. DOI: [{doi}]({doi_url}).",
        )
    open(readme_path, "w", encoding="utf-8").write(readme)

    # 3. src/components/CiteModal.tsx
    cite_path = os.path.join(ROOT, "src", "components", "CiteModal.tsx")
    cite = open(cite_path, encoding="utf-8").read()
    if doi not in cite:
        cite = cite.replace(
            "  year         = {2026},",
            f"  year         = {{2026}},\n  doi          = {{{doi}}},",
        )
        cite = cite.replace(
            "ORCID: https://orcid.org/0000-0001-5035-5983.",
            f"DOI: {doi_url} · ORCID: https://orcid.org/0000-0001-5035-5983.",
        )
    open(cite_path, "w", encoding="utf-8").write(cite)

    # 4. paper/submission/title_page_nature_energy.tex
    tp_path = os.path.join(ROOT, "paper", "submission", "title_page_nature_energy.tex")
    if os.path.exists(tp_path):
        tp = open(tp_path, encoding="utf-8").read()
        if doi not in tp:
            tp = tp.replace(
                r"\url{https://github.com/azontoghost/chronolca}",
                rf"\url{{https://github.com/azontoghost/chronolca}} (archived at \href{{{doi_url}}}{{DOI: {doi}}})",
            )
            open(tp_path, "w", encoding="utf-8").write(tp)

    # 5. paper/submission/cover_letter_nature_energy.md
    cl_path = os.path.join(ROOT, "paper", "submission", "cover_letter_nature_energy.md")
    if os.path.exists(cl_path):
        cl = open(cl_path, encoding="utf-8").read()
        if doi not in cl:
            cl = cl.replace(
                "All identifying author, affiliation, and repository details",
                f"All identifying author, affiliation, and repository details (including Zenodo archive {doi_url})",
            )
            open(cl_path, "w", encoding="utf-8").write(cl)

    print(f"Applied Zenodo DOI {doi} across CITATION.cff, README.md, CiteModal.tsx, Title Page, and Cover Letter.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
