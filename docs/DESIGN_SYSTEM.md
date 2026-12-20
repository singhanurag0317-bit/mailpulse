# MailPulse interface contract

MailPulse has a single neutral workspace design. Do not give the demo, tracker, onboarding, reminders, or account/settings views a separate visual identity. The application should look like one product from login through daily use.

- **Color:** use the semantic CSS variables in `apps/web/src/app/globals.css` (canvas, panel, elevated, line, ink, muted, accent and accent foreground). The native source in `apps/mobile/src/theme.ts` mirrors both light/dark palettes. Account colors identify accounts; red may indicate errors. Do not use changing decorative palettes for different features.
- **Typography:** Inter, with JetBrains Mono for counts/keyboard shortcuts, and the platform's readable defaults on Android.
- **Layout:** the shared `WorkspaceHeader`, neutral sidebar/navigation, border-separated content panels, compact 8–12px rounded controls and consistent spacing. Small screens retain the same tokens and controls while collapsing navigation or wrapping content.
- **Controls:** use shared `btn-primary`, `btn-secondary`, `icon-button` and `nav-item` styles; preserve visible keyboard focus and accessible labels. Use a descriptive heading for each view and real empty/loading/error states.
- **Appearance:** the root `WorkspaceTheme` applies the selected mode to the entire web application, persists it in browser local storage, and responds to changes in another tab. Default remains light; switching to a locked, demo, or authenticated page must not reset the choice.
- **Demo:** use fictional data only, with the same controls, scoring/hiring hints, application tracker and RemindersPanel as the real workspace. Never place demonstration records in the real database. Practice changes remain temporary.

The web and native source palette consistency checks run with `npm run test:access`. Visual/device validation of the Android app is still required; shared colors alone do not prove native feature parity or accessibility. When adding a screen, test both modes, keyboard navigation, desktop and narrow layouts, and avoid unrelated restyling.
