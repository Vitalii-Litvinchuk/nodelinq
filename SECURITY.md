# Security Policy

## Supported Versions

| Version | Supported |
| :--- | :--- |
| `0.4.x` | Yes |
| `0.3.x` | No |
| `0.2.x` | No |
| `0.1.x` | No |

## Reporting a Vulnerability

**Please do not report security vulnerabilities through public GitHub issues or discussions.**

Use **GitHub Private Vulnerability Reporting** (`Security` tab -> `Report a vulnerability`) so we can triage, validate, and develop a fix inside a private GitHub Security Advisory (GHSA) fork.

### Disclosure & Release Flow (GHSA <-> `npm audit`)

1. We acknowledge private reports within **72 hours**.
2. Once verified, we prepare a patch and regression test in a private GHSA fork.
3. We publish patched packages via **npm Trusted Publishing (OIDC)** with **Staged Publishing** (2FA approval + Sigstore provenance).
4. We publish the GitHub Security Advisory (requesting a CVE ID via GitHub CNA), which automatically propagates to Dependabot Alerts and `npm audit`.
