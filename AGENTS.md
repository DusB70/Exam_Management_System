# University Exam Management System

These instructions apply across the EMS npm workspace. Run the commands below from the repository root.

## Working in the repository

- Make server changes in `apps/backend` and user interface changes in `apps/frontend`.
- Check `packages/shared` before defining a type or utility used by both apps. When changing a shared contract, check its callers in both workspaces.
- Follow the patterns in the surrounding code and keep edits focused on the requested change.
- Follow [the Git workflow](GIT_GUIDELINE.md) when creating branches, commits, or pull requests.

## Credentials and sensitive information

- Never commit or push files containing server or database credentials, API keys, tokens, private keys, personal data, or other sensitive information to GitHub. This applies to every file type, including environment files, test scripts and fixtures, scratch files, logs, and database dumps.
- Use placeholders in tracked examples and load real credentials from local environment variables or an approved secret store. Review staged changes for sensitive information before committing, and keep it out of commit messages.

## User notifications

- Use the existing frontend notification components and patterns consistently throughout EMS. Ask for confirmation before sensitive or destructive actions, report failures with error notifications, communicate relevant status with informational notifications, and acknowledge completed actions with success notifications.
- Add the applicable notifications when implementing new features. Follow existing patterns for placement, appearance, and wording.

## Email templates

- Register every new outgoing EMS email type and any variant with different recipient instructions in [the email catalog](apps/backend/src/notifications/email-catalog.ts). Provide a default subject, body, and appearance so administrators and Exam Division staff can edit and preview it in the dashboard's **Email Templates** section.
- Send new emails through [NotificationsService](apps/backend/src/notifications/notifications.service.ts) so delivery uses the saved template. Define the personalization fields and supply their values at send time. Use sample values in previews and mark essential fields, such as recovery or marking links, as required.
- Verify that each new template can be previewed and saved, and that outgoing emails use the saved edits.

## Date format

- Display all user-facing dates in `DD/MM/YYYY` format with leading zeros, for example `05/02/2026`. Apply this consistently across screens, date controls, notifications, reports, and human-readable exports.
- Preserve the date formats required by APIs, database storage, and machine-readable integrations. Format dates for display at the presentation layer.

## Development and verification

- Run `npm run dev` to start both apps. Use `npm run dev:backend` or `npm run dev:frontend` to start one.
- Run `npm run lint` to check code style.
- Use `npm run test:backend` for backend tests and `npm run test:e2e` for Playwright tests covering user workflows.
- Run `npm run build` to verify that the shared package and both apps build together.
- Choose checks that cover the change and report their results, including anything you could not verify.
