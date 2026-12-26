# SHA repointing before archive

- **Date**: 2026-12-26
- **Target**: `origin/master` at `a81efe208769cf85a87a1e65919fad3b472e08b1`
- **Integration commit**: `34bb6035333aac29a3ae8899b4a61a014b84556e` "Record dog vaccinations and show reminders on the home screen (#16)"
- **PR**: https://github.com/magdalena-nt/PetHealth/pull/16 (merged by squash into `master`)
- **Evidence**: all four old commits are in the PR's commit list, and none is in the target history. The integration commit is in the target history and contains the migration, API, screens, reminders and tests. Its tree differs from `a5a7a7e` only in `README.md`, this change's `change.md`, `plan.md` and Phase 4 review, `src/components/vaccinations/UpcomingVaccinations.tsx` and `tests/e2e/reminders.spec.ts`.
- **Decision**: the user chose "Update and archive" for this mapping.
- **Rows repointed**: 30

This note records where the SHAs came from. It is not an implementation review and does not count as review coverage.

| Row | Old suffix (resolved OID) | New SHA |
| --- | --- | --- |
| 1.1 | `52246ac` (`52246ac1b243077d722dff52498b24793e17f1f1`) | `34bb603` |
| 1.2 | `52246ac` (`52246ac1b243077d722dff52498b24793e17f1f1`) | `34bb603` |
| 1.3 | `52246ac` (`52246ac1b243077d722dff52498b24793e17f1f1`) | `34bb603` |
| 1.4 | `52246ac` (`52246ac1b243077d722dff52498b24793e17f1f1`) | `34bb603` |
| 1.5 | `52246ac` (`52246ac1b243077d722dff52498b24793e17f1f1`) | `34bb603` |
| 1.6 | `52246ac` (`52246ac1b243077d722dff52498b24793e17f1f1`) | `34bb603` |
| 1.7 | `52246ac` (`52246ac1b243077d722dff52498b24793e17f1f1`) | `34bb603` |
| 2.1 | `c36f3fb` (`c36f3fb3c4c4b4fb40c99170b57d12c4d261e0bf`) | `34bb603` |
| 2.2 | `c36f3fb` (`c36f3fb3c4c4b4fb40c99170b57d12c4d261e0bf`) | `34bb603` |
| 2.3 | `c36f3fb` (`c36f3fb3c4c4b4fb40c99170b57d12c4d261e0bf`) | `34bb603` |
| 2.4 | `c36f3fb` (`c36f3fb3c4c4b4fb40c99170b57d12c4d261e0bf`) | `34bb603` |
| 2.5 | `c36f3fb` (`c36f3fb3c4c4b4fb40c99170b57d12c4d261e0bf`) | `34bb603` |
| 3.1 | `4a874ba` (`4a874ba9f1e4a76089c0ea0f47b436c1306ea4b3`) | `34bb603` |
| 3.2 | `4a874ba` (`4a874ba9f1e4a76089c0ea0f47b436c1306ea4b3`) | `34bb603` |
| 3.3 | `4a874ba` (`4a874ba9f1e4a76089c0ea0f47b436c1306ea4b3`) | `34bb603` |
| 3.4 | `4a874ba` (`4a874ba9f1e4a76089c0ea0f47b436c1306ea4b3`) | `34bb603` |
| 3.5 | `4a874ba` (`4a874ba9f1e4a76089c0ea0f47b436c1306ea4b3`) | `34bb603` |
| 3.6 | `4a874ba` (`4a874ba9f1e4a76089c0ea0f47b436c1306ea4b3`) | `34bb603` |
| 3.7 | `4a874ba` (`4a874ba9f1e4a76089c0ea0f47b436c1306ea4b3`) | `34bb603` |
| 3.8 | `4a874ba` (`4a874ba9f1e4a76089c0ea0f47b436c1306ea4b3`) | `34bb603` |
| 3.9 | `4a874ba` (`4a874ba9f1e4a76089c0ea0f47b436c1306ea4b3`) | `34bb603` |
| 3.10 | `4a874ba` (`4a874ba9f1e4a76089c0ea0f47b436c1306ea4b3`) | `34bb603` |
| 4.1 | `a5a7a7e` (`a5a7a7ec83812ffea8a5d3fce6237efdff80f89f`) | `34bb603` |
| 4.2 | `a5a7a7e` (`a5a7a7ec83812ffea8a5d3fce6237efdff80f89f`) | `34bb603` |
| 4.3 | `a5a7a7e` (`a5a7a7ec83812ffea8a5d3fce6237efdff80f89f`) | `34bb603` |
| 4.4 | `a5a7a7e` (`a5a7a7ec83812ffea8a5d3fce6237efdff80f89f`) | `34bb603` |
| 4.5 | `a5a7a7e` (`a5a7a7ec83812ffea8a5d3fce6237efdff80f89f`) | `34bb603` |
| 4.6 | `a5a7a7e` (`a5a7a7ec83812ffea8a5d3fce6237efdff80f89f`) | `34bb603` |
| 4.7 | `a5a7a7e` (`a5a7a7ec83812ffea8a5d3fce6237efdff80f89f`) | `34bb603` |
| 4.8 | `a5a7a7e` (`a5a7a7ec83812ffea8a5d3fce6237efdff80f89f`) | `34bb603` |
