# PO notes / constraints
Status: RECEIVED (2026-12-05T13:39+07:00)

## Exact PO instructions & preferences
1. **Discovery flow:** Read and understand the SRS, launch internal critique across role chats first to distinguish standard best practices vs. custom/ambiguous business decisions, then ask PO concise multiple-choice questions for quick confirmation.
2. **UI/UX Pro Max skill check:** Explicitly check whether `ui-ux-pro-max` skill is installed/downloaded yet. (Verified 2026-12-05: NOT installed locally, globally, or in marketplace.)
3. **Brand / Logo:** Main software logo must feature a corner/section of a castle inspired by **Corbenic Castle** from Arthurian legend ("hình một góc lâu đài/castle lấy cảm hứng từ lâu đài corbenic trong truyện").
4. **UI Aesthetic:** Medieval-inspired, **not overly dark**, with a touch of **vintage** feel ("phong cách medieval tí, nhưng ko quá tối tăm, vintage chút cũng oke") — must still satisfy SRS BR-05 / Principle 4 (3–5 second scannability, high information density, clean laptop + iPhone PWA responsiveness).
5. **Build & Git Push Authorization (2026-12-05T16:41+07:00):** PO explicitly approved `git push -u origin main` and G2 implementation start (`T-001` dispatched to standalone `Dev2`).
6. **Authorship, Copyright & Brand Protection (`Huynh Gia Han`):** Include explicit attribution (`by Huynh Gia Han`) in `README.md`, package metadata (`pyproject.toml`, `package.json`), subtle UI footer, `LICENSE` + `NOTICE` file, and a clear Trademark/Brand notice reserving the **Corbenix** name and official castle-corner logo (`assets/logo-corbenix-official.jpg`) so open-source forks must preserve attribution and cannot claim authorship or misrepresent the brand/logo. (Full legal/packaging details finalized cleanly in `T-007`.)
