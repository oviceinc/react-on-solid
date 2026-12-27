# Security policy

Report a suspected vulnerability privately through [GitHub Security Advisories](https://github.com/oviceinc/solid-react-compat/security/advisories/new). If private reporting is unavailable, open an issue titled "Private security contact requested" with no technical details. Maintainers can then arrange a private channel.

Include the affected package and build tool versions, whether the problem occurs in development or production, a minimal reproduction, and the impact. Use synthetic data and remove credentials, private registry URLs, and user information. Please coordinate disclosure with the maintainers before publishing a proof of concept.

Security fixes target the latest stable release. Include a stable reproduction for a dev build when possible. The compatibility layer runs code with the same privileges as the host page. Only load components and Vite plugins you trust. The bundle check detects specific runtime modules and provides no security isolation.
