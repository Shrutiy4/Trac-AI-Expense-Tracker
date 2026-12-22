# Final functional regression

The final selected backend suite passed 162/162 with zero failures and zero skipped tests. It ran with a newly created local MongoDB 7 container and `MONGODB_TEST_URI` pointing to its loopback port. The container was stopped afterward.

The command was `node --test --test-concurrency=2 <selected backend/test/*.test.js files>`. The selection excluded security-focused tests and files matching Safety, Authorization, Enumeration, Logout, Schema, rateLimit, allowedOrigins, safeLogger, refreshTokenRotation, refreshSession, accountDeletion, ownerStatusStream and imageSignature. This is a functional subset and does not replace the complete CI suite.

Frontend tests passed 18/18. ESLint and the Vite production build passed. The build used a unique temporary output directory. The targeted assistant and date tests passed 22/22 after a test fixture was corrected.

The final Docker image build succeeded. The browser journey was run against the preceding image. The date fix was verified by its unit test and build, and the corrected browser journey remains outstanding.
