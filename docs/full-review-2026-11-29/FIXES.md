# Full-review fixes 2026-11-29: package reports (incl. mobile mirror notes)

---

WP4 is done. tsc has no errors in my two files. The errors it still prints are all in `src/app/(dashboard)/onboarding/SellerWizard.tsx`, which another package is editing. Nothing was committed or pushed, and no runtime test was run.

Files:
- C:\dev\taseerak\src\app\(dashboard)\supplier\dashboard\rfq\[id]\page.tsx (edited)
- C:\dev\taseerak\src\lib\dismissReasons.ts (new)

**Fixed**
- **#9 (pickup steps on the seller's deal):** `DealProtection` now gets `pickup={rfq.delivery_required === false}` and `pickupPlace`. The place is the seller's city, or region if no city. A new `myPlace` state comes from the profile load. For an independent seller it is `''`, the same rule the buyer orders page uses.
- **#4 (seller's own unit):**
  - `item_prices[].unit` now always stays the buyer's unit (`it.unit`).
  - When the seller prices by another unit, it goes in a new key `price_unit`, via a new helper `priceUnitOf()`. `unit_price` is per `price_unit` when that is set.
  - The code that reads a stored unit now uses `price_unit || unit`, so offers saved before this change still work. That covers reopening a sent offer for edit (`draftFromOffer`), saving an offer's prices to «أسعاري», the local remembered prices, and the stored copy used by «املأ أسعاري السابقة». That last one matters: without it, a line priced by another unit would be refilled and multiplied by the buyer's quantity.
- **#4/#5 (unit price on one-line offers):** an offer on a request with exactly one item, priced in the buyer's unit, now writes `offers.unit_price` from that line. It stays null when the seller used another unit.
- **#41 (pause/range found only after typing):** a new `checkSellBlock()` runs when the page opens. It calls the `get_seller_settings` RPC and checks for this seller's row in `rfq_recipients` (looked up with the acting id, the same rule the database uses). If the seller did not receive the request:
  - receiving paused → a notice above the form;
  - cities or regions mode with the request's city/region not in the list → an out-of-range notice.
  
  The owner gets a button that opens selling settings («استأنف الاستقبال» / «افتح إعدادات البيع»). A team member is told the account owner changes it. The check runs again after the settings are saved.
  
  Radius mode is not checked on the page because it needs the server's distance; the existing error on send still catches it. The form is not hidden, so the server stays the final word.
- **#31 (two lists of hide reasons):** created `src/lib/dismissReasons.ts` with the shared `DISMISS_REASONS` (ar/en/ur) and a `dismissReasonLabel(r, locale)` helper. On this page:
  - the quick-reason chips come from that list and are shown in the reader's language;
  - the chip saves its Arabic text (`r.ar`) in a separate `dismissChip` state, and the free-text note stays in `dismissReason`;
  - the stored reason is the chip and the note joined with «، ».
  
  **The dashboard package should know:** I changed the old reason «خارج تخصصي» to «لا أبيع هذه المواد» to match #30. The other four reasons keep their old Arabic text. The dashboard should import this file and delete its own `DISMISS_REASONS` in `supplier/dashboard/page.tsx`.
- **#30 (wording in this file):** every on-screen «تخصص/تخصصاتك/specialty» became «ما تبيعه». Where the text speaks to an independent seller (the materials list and the «اختر…» step), it says «ما تسعّره» instead. This covered the profile-steps text, the not-found text, the materials list title and hint, the setup-steps item, and the «nothing matches» card.

**Skipped**
- No price-unit display for the buyer here; that belongs to the buyer and order packages.
- No migration. `price_unit` is just a new jsonb key, and the database's `award_rfq_item` still copies `unit`, which is now the buyer's unit, which is correct.

**Mobile app must mirror**
1. In the offer's `item_prices`: keep `unit` = the buyer's unit, write `price_unit` only when the seller's unit differs, and read `price_unit || unit` everywhere.
2. For a request with one item priced in the buyer's unit, write `offers.unit_price`.
3. Pass the pickup flag (`rfq.delivery_required === false`) and the pickup place to the seller's deal steps.
4. Check pause and range when the pricing screen opens (`get_seller_settings` plus a lookup in `rfq_recipients`), and show a resume / open-settings action.
5. Use the shared `DISMISS_REASONS` and save `r.ar`.
6. Say «ما أبيعه/ما تبيعه» («ما أسعّره» for an independent seller) instead of «تخصص».

---

WP-2 is done in my three files, and nothing is committed. tsc shows no errors in them. The only errors left are in src/app/(dashboard)/onboarding/SellerWizard.tsx (workshop/online comparisons and a type mismatch), which another package owns. The dev server was not run, so none of this has been checked in a browser.

Fixed:
- **#11 pickup wording (src/lib/dealStage.ts):**
  - `dealStage(offer, who, locale, opts?: { pickup?: boolean })` takes a pickup flag as a new optional 4th argument. Without it, it reads the new exported `isPickupDeal(offer)`. That returns true when the row has `pickup === true`, `delivery_required === false`, or a joined `rfq`/`rfqs` with `delivery_required === false`.
  - Pickup deals get their own wording for the accepted, delivered and advance_due stages, for buyer and supplier, as full labels and short badges, in ar/en/ur. Examples: «تمّ اختيار العرض — بانتظار تجهيز المورد للطلب», «جهّز المورد الطلب — استلمه وأكّد الاستلام», «جهّز الطلب للاستلام», «بانتظار استلام المشتري». The supplier's "invoice uploaded" label has a pickup version too.
  - `memberDealLabel(d, locale, opts?)` has pickup versions for the delivered, late, invoice-uploaded and advance_due states.
  - Every existing call still compiles unchanged and gets the old delivery wording unless the row carries the flag.
- **#11 award reason (src/lib/awardReasons.ts):** `awardReasonChips(locale, opts?: { pickup?: boolean })`. On pickup the 'delivery' chip reads «أسرع تجهيز» / "Ready soonest". The saved key stays 'delivery'.
- **#11 offer page:** it sets `pickup = rfq.delivery_required === false` and passes it to `dealStage` and `awardReasonChips`. On pickup:
  - the place label reads «الموقع»
  - the section heading reads «السعر والاستلام»
  - the home-buyer total note reads «يشمل الرسوم» instead of «يشمل التوصيل والرسوم»
- **#5 unit price row:** a one-item request now falls back to `item_prices[0].unit_price` (the entry with `item_index` 0, or the only entry) when `offers.unit_price` is null.
- **#4 `price_unit` on the offer page:**
  - The single-item unit price shows «… ر.س لكل <supplier unit>» when the supplier's unit differs from the buyer's.
  - Per-line pricing shows «price لكل <supplier unit> · الكمية <qty> <buyer unit>», never «price × qty». The plain «×» form stays only when the units match.
  - The supplier's unit comes from `price_unit`. For older offers that stored it in `unit`, the page compares `unit` with the request line's unit and treats a difference as the supplier's unit.
- **#37:** the request item list shows «· مع التركيب» or «· بدون تركيب» from `with_install` / `install_declined`. A single-item request shows an «التركيب» row instead.

Skipped:
- **#52:** the plan marks it "only if decided to merge the note", and no decision was given.
- **Supplier loss notice:** I did not change it. The text is built on the server (migration 299, `notify_supplier_offer_status`) from the 'delivery' key, so it still says delivery on pickup requests. That needs a DB migration.
- **Other callers:** I did not pass the pickup flag at call sites outside my files. Those are contractor/rfq/[id] (`awardReasonChips` at lines 450 and 673, `dealStage` in several places), orders, the supplier deals and dashboard pages, and navBadges. They get pickup wording automatically only if their offer rows include `rfq.delivery_required` (or `pickup: true`); otherwise they should pass `{ pickup }`.

Mobile app must mirror:
- the pickup wording in `dealStage` and `memberDealLabel` (it shares src/lib, so it gets it if it imports these files; its call sites need to pass `{ pickup }` or join `rfq.delivery_required`)
- the «أسرع تجهيز» award chip on pickup
- «الموقع» and «السعر والاستلام» on pickup offer views
- the one-item unit price fallback to `item_prices[0].unit_price`
- showing `price_unit` as «لكل <unit>» next to the quantity in the buyer's unit, never multiplied, including the legacy `unit` mismatch check
- «مع التركيب / بدون تركيب» in the offer's request item list

---

WP12 (admin) is done. tsc shows no errors in my files. The only errors left are in src/app/(dashboard)/onboarding/SellerWizard.tsx, which belongs to another package (SellerSituation type changes). I did not commit or push. supabase/functions/admin/ is deleted in the working tree but not staged.

Fixed:
- **#36**: admin/accounts/page.tsx now says «مشتري» instead of «مشترٍ».
- **#2 closed accounts**: a closed account is detected by `profiles.closed_at` (comes with WP13 migration 309), with the `@deleted.invalid` sign-in email as the fallback.
  - Server, in api/admin/action/route.ts: a helper `targetOf()` reads `profiles.*` so it works before 309 lands. `set_password` and `set_banned(false)` on a closed account now return 403 «الحساب مغلق نهائياً ولا يُعاد فتحه». Banning a closed account is still allowed.
  - Server, in api/admin/reset-link/route.ts: returns 403 `closed` for a closed account.
  - UI, admin/users/[id]/page.tsx: shows a «مغلق نهائياً» badge, an explanation box and «حالة النشاط» = مغلق نهائياً. The password, re-activate, suspend/close and AccountModeration tools are hidden, and the seller-kind select is disabled.
  - UI, admin/page.tsx: the list shows «مغلق نهائياً» and hides the password button for closed accounts (`isClosedAccount`).
  - UI, admin/accounts/page.tsx: the status chip shows «مغلق نهائياً» instead of «موقوف» (uses `r.closed_at` or the email).
  - ResetLinkButton.tsx shows Arabic messages for the `closed` and `admin_target` errors.
- **#25 admin targets**: reset-link and close-account now return 403 `admin_target` when `role='admin'` (close-account checks this before calling the RPC). The user page also hides the password and moderation tools on admin accounts.
- **#26**: reset-link treats a `@phone.taseerak.com` email as `no_email`.
- **#27**: the support view reads `profiles.banned_until` and `ban_reason`, using the later of that and the Auth ban, and shows the reason. It reads `commercial_registration` instead of `cr_number`. It adds a hint for closed accounts. A placeholder email shows as «لا يوجد بريد (سُجّل بالجوال)» and no longer raises the "unconfirmed email" hint.
- **#28**: in messages/page.tsx, an admin who is not a party to the conversation gets a read-only note in ar/en/ur instead of the message box.
- **#29**: both seller-kind selects (admin/page.tsx and users/[id]/page.tsx) now call `rpc('admin_set_seller_kind', {p_user, p_kind: 'independent'|'company', p_activity, p_note: null})`. The value 'company' sends `p_activity` null. There is a confirm prompt before the call. The direct `provider_type` update is gone.
- **#46**: an admin account now shows «إدارة» in the list, the CSV, the user page header and the classification section. Both selects show a legacy `provider_type` (broker, price_agent, workshop, online_store, dealer) as a disabled "(نوع قديم)" option instead of «وسيط تسعير».
- **#47**: `list_emails` returns `email: null` and `email_confirmed: false` for `@phone.taseerak.com`, so the list, the search, the CSV and the password modal no longer show it.
- **#49**: removed the subscription select that called the non-existent `admin_set_subscription`, and deleted the dead `supabase/functions/admin/` folder (no callers left in src).

Skipped / follow-ups:
- `admin_set_seller_kind` and `profiles.closed_at` must exist (WP13 migration 309). Until then the seller-kind change errors with "function not found". Closed detection still works without 309 through the email fallback.
- Deleting the folder does not remove the deployed edge function «admin» from Supabase. Someone with access needs to delete it in the dashboard or via the CLI; I did not do this.
- `admin_search_accounts` (migration 307) does not return `closed_at`, so the accounts list relies on the email check unless WP13 adds it there.

The mobile app must mirror:
- If the app has admin screens: hide the password, reset-link and re-activate tools on closed and admin accounts.
- If the app has admin screens: change the seller kind through the `admin_set_seller_kind` RPC instead of updating `provider_type` directly.
- If the app has admin screens: show «إدارة» for admin accounts and treat `@phone.taseerak.com` as no email.
- In the app's messages thread, an admin who is not a party gets read-only, with no message box.
- Nothing else is user-facing for buyers or sellers.

---

I fixed WP-5 (#10) and WP-7 (#17, #45) in my five files. tsc shows no errors in them. The only remaining tsc errors are in `src/app/(dashboard)/onboarding/SellerWizard.tsx`, which WP-8 owns (`setKindLocked`/`kindLocked` missing, comparisons against the removed workshop, online and company values). Nothing committed or pushed, and I did not run the dev server.

**Fixed**
- **#10 Wording on pickup deals** (`src/components/shared/DealProtection.tsx`, `src/app/(dashboard)/supplier/deals/page.tsx`). Pickup means `rfq.delivery_required === false`.
  - **Deal component, delivery section:** when `pickup` is set, it uses pickup wording in all three languages:
    - the done line: «أكّدتَ تجهيز الطلب» for the seller, «أكّد صاحب الحساب تجهيز الطلب» for the account owner, «الطلب جاهز للاستلام» for the buyer
    - the seller's waiting texts (team member, waiting for advance payment, invoice uploaded, no invoice yet)
    - the button «الطلب جاهز للاستلام»
    - the confirm dialog «هل جهّزت الطلب كاملاً ليستلمه المشتري؟…» with OK «نعم، الطلب جاهز»
    - the note shown while the advance payment is due
    - the buyer's invoice hint «يرفقها المورد قبل تأكيد تجهيز الطلب»
  - **Deals list:** the select now also fetches `rfq.delivery_required`.
    - The next-action button reads «أكّد تجهيز الطلب» on pickup deals.
    - The two date chips read «متأخر عن موعد تجهيز الطلب» and «موعد تجهيز الطلب للاستلام:».
  - **Not done here:** the supplier's RFQ page still does not pass `pickup` to DealProtection. That page belongs to WP-4. Until it passes `pickup={rfq.delivery_required === false}`, the seller's deal page keeps the delivery wording.
- **#17 Same seller menu on every page** (`src/components/shared/AppShell.tsx`, `src/lib/nav.ts`, deals page).
  - **AppShell:** on supplier pages it reads the seller's `provider_type` from the profile of `acting_uid()`. It does this at most every 2 minutes and saves the result per device under `tsk_shell_seller1`, tied to the account id. `clearShellCard()` clears it on sign-out.
  - **Rules it applies on every page:**
    - Items marked `notSingleShop` are hidden for `retail_shop`, unless you are on that page. They stay hidden until the seller is known, so they don't flicker.
    - An independent seller gets `independentLabel`, i.e. «ما أسعّره».
    - The company-only hiding now uses `provider_type` when it is known, otherwise the kind remembered on the device. It also updates that remembered kind on the device.
    - A team member gets the generic menu, as before.
  - **getNav:** the `opts` parameter is removed. The «فروع الشركة» and «فريق العمل» items carry `notSingleShop: true`, and «ما أبيعه» carries `independentLabel`. `ShellNavItem` gained the two optional fields.
  - **Deals page:** no longer passes opts.
- **#45 livePrices flag** (`src/lib/features.ts`, `src/lib/nav.ts` comments). WP-6 has already wired `FEATURES.livePrices` to the dashboard prices nudges, so I kept the flag and changed what its comment says. It now gates only the home nudges.
  - «أسعاري» stays in the menu on purpose. The page is private (migration 160) and is the only place to save pack prices (UX-031). Tying the menu item to the flag would hide that page.

**Skipped**
- Passing `pickup` to DealProtection on the supplier RFQ page, because that file is outside my package (see #10).

**What the mobile app must mirror**
1. **Pickup wording on the seller's deal steps** (`delivery_required === false`): the done line, the waiting texts, the button «الطلب جاهز للاستلام», the confirm dialog and the advance-payment note, plus the buyer's invoice hint.
2. **Deals list on pickup deals:** next action «أكّد تجهيز الطلب» and the date chips «موعد تجهيز الطلب للاستلام» / «متأخر عن موعد تجهيز الطلب».
3. **Seller menu from `provider_type`** (`acting_uid` profile), the same on every screen: a single shop has no Branches or Team, an independent seller sees «ما أسعّره», and a team member gets the generic menu.
4. **«أسعاري» always shown;** the livePrices flag gates only the home nudges.

---

I fixed all seven WP6 items, and tsc shows no errors in my two files. The only tsc errors are in src/app/(dashboard)/onboarding/SellerWizard.tsx (WP8's file): "workshop"/"online" comparisons and a missing `kindLocked`. Nothing was committed.

**What I fixed** (src/app/(dashboard)/supplier/dashboard/page.tsx and src/components/shared/navBadges.ts):

- **#19 menu badge:** `supplierCounts` now skips small requests (`r.small === true`). It also applies the same filters as the dashboard. When a request is not `r.received`, it checks verified_only, `tierAllowed(target_tiers, supplier_tier)`, nearby_only and target_regions against the main region plus branch regions. To do this it now also reads `profiles` (supplier_tier, verification_status, region) and `branches` for `acting_uid`.
- **#20 hiding in the small-requests tab:** hiding a request now also removes it from `smallRfqs`. Undo puts it back in the small list when `r.small`, otherwise in the main list. If the small tab empties, the filter goes back to «لم تُسعَّر بعد».
- **#40 one win rate:** I removed the local `decided`/`winRate`, so every win-rate figure now comes from `my_win_stats`.
  - The «نسبة فوزك» card now counts against decided offers: «فزت بـ X من N عروض قرّر فيها المشتري (أرسلت …)». When nothing is decided yet it says so instead.
  - The donut's centre shows the `my_win_stats` rate labelled «نسبة الفوز · 90 يوماً». With no decided offers it shows the number of offers instead.
- **#14 location:** the 'loc' step now uses `sellerLocationDone(profile)` from src/lib/sellers.ts, which WP8 had already added. For an agent the city is enough; others need the pin, or a district / national address saved before the pin existed.
  - Labels: «حدّد مدينتك» for an agent or anyone without a city; «حدّد موقع محلك على الخريطة» for a shop that has a city but no pin. The next-step card explains the pin.
  - The hero «أكمل ملفك لتصلك الطلبات» now shows only when "what you sell" is missing or region/city is missing. A missing pin no longer triggers it.
- **#45 «أسعاري» nudges:** these now follow `FEATURES.livePrices` (it is off for launch). This hides the prices checklist step and the matching next-step card, the hero's «أضف أسعارك المحفوظة» button, the empty-state prices button (the grid becomes 2 columns), «املأ أسعارك مسبقاً» on the missed-requests card, and the «استعمل أسعارك المحفوظة» tip.
- **#57:** the button and comments now say «ليس لدي» instead of «ما عندي».
- **#31:** the local list is gone. The page imports `DISMISS_REASONS` from src/lib/dismissReasons.ts, which WP4 had already created with the shape `{ar,en,ur}` and no `k` field. The dashboard still stores `r.ar`.

**Skipped / coordination:**
- I did not create src/lib/dismissReasons.ts because it already existed. Its 4th reason is now «لا أبيع هذه المواد» (it used to be «خارج تخصصي»).
- The dashboard now imports `FEATURES` from src/lib/features.ts. If WP7 deletes the `livePrices` flag instead of wiring it up, the `PRICES_NUDGE` constant near the top of the page must change.

**What the mobile app must mirror:**
1. The seller home badge leaves out small requests and applies the same tier / verified / region filters, unless the request is `received`.
2. Hiding a request in the small tab removes it from that tab, and undo returns it to the list it came from.
3. Every win-rate display uses `my_win_stats`, counted as won out of won + lost, labelled as the last 90 days.
4. The location check uses `sellerLocationDone`: an agent needs only the city, others need the pin. "Requests won't reach you" wording only when region/city or "what you sell" is missing.
5. The saved-prices nudges are hidden while `FEATURES.livePrices` is off.
6. The button reads «ليس لدي», and the hide reasons come from the shared `DISMISS_REASONS` with `ar` as the stored value.

---

WP-1 and WP-3 are fixed in my two files. tsc has no errors in them. The only tsc errors left are in `src/app/(dashboard)/onboarding/SellerWizard.tsx` (another package): the workshop/online comparisons and `kindLocked`. Nothing committed or pushed.

**Fixed in `C:\dev\taseerak\src\app\(dashboard)\contractor\rfq\[id]\page.tsx`**
- **#3:** In the one-item edit form, the material name is now read-only text. Under it is a «اطلب مرة أخرى» link to `/contractor/rfq/quick?from=<id>`, which keeps the current request and its offers. `doSaveEdit` always sends the existing `product_name`, and a name change no longer counts as a material change. The old sector and specialty can no longer be sent with a new name, so offers are not wiped and the request is not sent to the old specialty's suppliers. I chose this over re-detecting the specialty because detection inside the old sector can still route wrongly.
- **#38:** Home buyers no longer see the unit select in the edit form. The quantity label uses `qtyQuestion(rfq.unit)`, the same question as the quick page. The saved unit is always `rfq.unit`, and the unit check is skipped for home buyers.
- **#37:** A new `installChip(it)` shows «مع التركيب» or «بدون تركيب» (from `install_declined`) in the requested-materials list, on both the phone and desktop layouts. The multi-item matrix header now also shows «· بدون تركيب».
- **#5:** Prices on a one-line request now come from `item_prices[0]` (`firstLine`), not `offers.unit_price`. This applies to the «سعر الوحدة» row, the market-average comparison and the budget check. The budget check no longer uses `total_price`, which includes delivery and installation. An old offer without lines uses the goods part (total minus charges) instead.
- **#32:** New helper `perBuyerUnit(entry, item)` gives the price per the buyer's unit, material only. It is the seller's unit price when the units match; otherwise the line's material total divided by the buyer's quantity. The matrix budget check and the single-offer budget check both use it, so they never compare across units.
- **#34:** The single-offer list now shows `item_prices[0]`'s offered spec, warranty and catalog link.
- **#4 display:** New helper `priceUnitOf(entry, item)` = `price_unit`, else `entry.unit` (older lines stored the seller's unit there), else the item's unit.
  - The matrix and single list show «X ر.س / <seller unit>».
  - A one-line offer priced in another unit shows «السعر لكل كرتون، وطلبك 100 حبة».
  - The item-pricing list shows «price × qty» only when both are in the same unit. Otherwise it shows «qty (buyer unit) · price / seller unit».

**Fixed in `C:\dev\taseerak\src\app\(dashboard)\contractor\orders\[id]\page.tsx`**
- **#4:** Each PO/invoice line carries `unit` = the buyer's unit (from `rfq.items[idx]`) and `priceUnit` when the seller's unit differs. This works for new `price_unit` lines and for older awards or lines that stored the seller's unit in `unit`. The unit price cell shows «price / seller unit». On phones, «qty × price» becomes «qty · price / unit» when the units differ. Line totals and the VAT sums are unchanged.
- **#33:** Both the per-item award path and the whole-offer accept path now carry the requested spec (`reqSpec`) and the offered spec (`offSpec`), plus warranty, notes and the seller's catalog (the award path used to drop the catalog). A new `specBlock` shows «المطلوب:» and «المعروض:» when they differ, and one line when they are the same or only one exists.

**Skipped or left to others**
- **#5:** I did not change the buyer's `isMulti` (more than one item). It drives the award-matrix layout versus the single list, and the fallback above covers one-line requests. Making the supplier side match, and writing `unit_price` there, is WP-4's file.
- **#3 on the server:** `edit_rfq` re-detecting the specialty is a database change and not in my files. It is no longer needed for the web, because the name cannot change.

**What the mobile app must mirror**
1. Request detail edit: make the material name read-only with a link to request again, hide the unit picker for home buyers and use `qtyQuestion`, and keep sending the existing `product_name` and unit.
2. Show «مع التركيب» or «بدون تركيب» (`install_declined`) on the requested lines and the matrix header.
3. For one-line requests, read the unit price, market average and budget from `item_prices[0]`. Use a per-buyer-unit budget check (material total over the buyer's quantity when the units differ). Show the offered spec, warranty and catalog in the offer list.
4. `price_unit` display rules: seller unit is `price_unit`, else `entry.unit`, else the item's unit. Never show «price × qty» across two units.
5. PO/invoice: quantity in the buyer's unit, unit price labelled with the seller's unit, and «المطلوب» and «المعروض» specs plus the catalog on every line in both award paths.

---

WP-10 and WP-11 are fixed in the six files I own. tsc (`node node_modules/typescript/bin/tsc --noEmit --skipLibCheck`) passes with no errors. Nothing committed or pushed, and the dev server was not run, so none of this has been tried on screen yet.

**Fixed**
- **#18** `src/app/(dashboard)/settings/page.tsx`: the Documents tab text now follows `my_pricing_gate().enforce`. The page calls the RPC together with `acting_uid` for suppliers.
  - Enforce on: the old «مطلوب للتسعير» text.
  - Enforce off: a new `docsSubSoon` in ar/en/ur: «أضف رقم السجل التجاري، فسيُطلب للتسعير قريباً. أما رفع الشهادة فاختياري للحصول على شارة «موثّق».»
  - Independent sellers and team members already never see this tab (`showDocs`).
- **#30** «ما أبيعه / ما أسعّره» now replaces «تخصصاتي / تخصصك» in my files:
  - `supplier/specialties/page.tsx`: the page and AppShell title is «ما أبيعه», or «ما أسعّره» for an independent (from `storedSellerKind`). Changed to match: the subtitle, the unsaved-changes question, the save-failed and load-failed messages, the team-member read-only note, the CR analysis messages and the «… محفوظ (n)» bar. The unused `txt` keys were updated too.
  - `SellSettingsSheet.tsx`, both places: «اختر الطلبات التي تصلك، ويبقى ما تبيعه/ما تسعّره محفوظاً.»
  - `supplier/team/page.tsx`, owner-only list: «وما تبيعه الشركة» instead of «والتخصصات».
- **#42** `supplier/team/page.tsx`: the `/support?topic=kind` link is gone. For a non-company account the page now:
  - shows `KindRequestStatus` (pending or rejected);
  - before any offer, links to `/settings?tab=profile`, where the seller can switch the kind himself;
  - after an offer, opens `<KindChangeRequest to="company">` inline, with a reload once sent.
  - It checks for offers with a head count on `offers` where `supplier_id` is the user. I added this because the form's text says «أرسلت عروضاً من قبل».
- **#57** `src/lib/discovery.ts` `inviteText`: rewritten in MSA with no emoji, e.g. «يطلب مقاولون وأصحاب مشاريع في … أسعار … يومياً.» and «وإن لم ترغب في تلقي رسائلنا، فأرسل كلمة «إيقاف».». The stop keyword is unchanged.
- **#12** `contractor/project/new/page.tsx`, same rules and messages as the quick page:
  - **Delivery or pickup:** `deliveryRequired` is now `boolean | null` and starts at null. A draft restores it only if it holds a real true/false.
  - **Blocking:** null adds «التوصيل أو الاستلام» to the missing fields, which blocks sending, scrolls to the choice and shows a gold ring with the quick page's message. The district is required only when delivery is chosen, and the summary line says «لم تُحدَّد طريقة الاستلام بعد».
  - **Unchanged:** «حدّد موقعي تلقائياً» still sets delivery, because the buyer tapped it.
  - **Installation:** each installable line now has a «مع التركيب / بدون تركيب» radio instead of the checkbox; it is stored as `install_choice` on the line, and old drafts with `with_install` count as «مع التركيب».
  - **Before sending:** an installable line with no choice stops the send with the quick page's message and focuses that line.
  - **Written to the request:** `with_install: true` or `install_declined: true`, on installable lines only. `delivery_required` is written as true or false.

**Skipped**
- I did not rename the buyer-side «تخصص» in the BOQ page. That is how a buyer's line is classified, not what the seller sells.
- **Outside my files:**
  - `src/app/(dashboard)/contractor/tender/[id]/page.tsx:318` still writes `deliveryRequired: true` into the BOQ draft. Because a restored draft keeps a real true/false, a request started from a tender will arrive with delivery already chosen. That should become null or be dropped.
  - Per the plan, the rest of #30 belongs to other packages: the supplier request page, register and PricesComingSoon.

**Mobile app must mirror**
- Seller settings: the Documents text follows `my_pricing_gate().enforce` («سيُطلب للتسعير قريباً» while enforcement is off).
- The «ما أبيعه / ما أسعّره» page title and messages on the specialties screen, and the selling-settings subtitle.
- The team screen sends a kind change to `request_seller_kind_change` through the KindChangeRequest form (or to settings before any offer), never to support.
- BOQ/project request: delivery or pickup is required with no default, and every installable line needs «مع التركيب / بدون تركيب», writing `with_install` or `install_declined`.
- The supplier invite text, if the app has a copy of it.

---

WP-8 and WP-9 are both done. tsc (`node node_modules/typescript/bin/tsc --noEmit --skipLibCheck`) passes with no errors across the whole tree. I did not commit or push, and I edited only my package's files.

**Fixed, WP-8 (onboarding, seller kinds):**
- **#1** Saving the seller's situation no longer downgrades a company.
  - `kindForSituation(s, chosenActivity, currentProviderType)` in `src/lib/sellers.ts` now returns `null` when nothing changes, and the wizard then skips `set_seller_kind` completely.
  - An existing company account keeps whatever provider_type it has saved: the four activities, the bare `company`, and old `dealer`/`workshop`/`online_store` values.
  - Only a brand-new seller defaults to retail_shop.
  - The «لدي محل أو شركة» card has a one-tap activity choice: محل / شركة تجارية / وكيل وموزّع / مصنع. A saved activity starts selected. An old activity that is no longer offered is shown as «المحفوظ حالياً: …» and stays as it is unless the seller taps another one.
  - The «أعمل في محل» path also keeps an existing company value.
- **#14 (wizard side)** New shared helper `sellerLocationDone(profile)` in `sellers.ts`: for a pricing agent, region + city is enough; everyone else also needs a map pin, a district or a national short address. The wizard uses it to pick the step a returning seller resumes on, and still asks shops for the pin. WP-6 should call the same helper from the dashboard.
- **#15** The first-screen subtitle now reads «…حتى أول عرض ترسله، وبعده يحتاج التغيير إلى موافقة الإدارة» in all three languages. I removed the dead KIND_LOCKED branch, its support link and its state.
- **#16** The employee box now warns that once he sends offers from this account it can no longer join the shop's team, and suggests waiting for the owner's invitation.
- **#23** `activityLabel` has labels for the old values (dealer, workshop, online_store). A new `hasCompanyActivity()` is used in `onboarding/page.tsx` and in `SellerKindPicker`, so those sellers see «المحفوظ حالياً» instead of «مطلوب: اختر».
- **#43** In `supplierPacks.ts`, the SHOP_TYPES card «ورشة نجارة وأثاث» is now «أثاث وأبواب خشب». The pack «أثاث وورش نجارة» is now «أثاث ونجارة».
- **#44** `SellerSituation` is now only `'shop' | 'employee' | 'agent'`. I deleted the workshop/online/company branches in the wizard: labels, placeholders, the bad_activity retry, the coAct check and the header comment. `situationNeedsPin` now covers shop and employee only.
- **#57** The first choice now reads «لدي محل أو شركة».

**Fixed, WP-9 (sign-up, login, guest):**
- **#7** The role card in `PhoneOtpForm` is now «أبيع» with the subtitle «لديك محل أو شركة، أو تعمل في محل، أو تجلب الأسعار من السوق…» (ar/en/ur). The buyer-form switch line and the login hint now say «تبيع مواد أو تسعّرها؟». I also updated the comments.
- **#13** A guest who presses send now goes to `/login?m=phone&next=/contractor/rfq/quick?guest=1` when `BUYER_PHONE_LOGIN && firebaseReady()`. Otherwise he goes to `/register?next=…guest=1`, and the copy no longer promises a mobile number. On the register page, the «أسرع برقم جوالك» link now carries `next`.
- **#39** When PHONE_OTP_ENABLED, the register-to-login redirect keeps the link's meaning: `role=supplier`, `as=seller` or `kind=` become `as=seller`, and `next` and `ref` are kept.
- **#56** The register page links to `/contact?topic=problem` (the CR check) and `/contact?topic=partnership` (company accounts) instead of mailto. `/contact` does not read `?topic` yet, so it opens without a topic chosen; that page is not in my package.
- **#18** The company card in `JoinSupplier` now says that during the launch a seller can price without waiting for the CR, and adds it from Settings for the «موثّق» badge.
- **#30** register `sl1` is now «طلبات مطابقة لما تبيعه في منطقتك فقط» (ar/en/ur), and `PricesComingSoon` now says «تصلك طلبات ما تبيعه في صفحتك الرئيسية».

**Skipped:**
- I did not change the database for #23: `set_seller_kind` refusing workshop/online_store, and moving existing rows, belong to WP-13 (migration 310). The web side now handles those old values either way.

**For the mobile app to mirror:**
1. Run `npm run sync-shared` for `sellers.ts` and `supplierPacks.ts`. After the sync, the app's SellerWizard will **fail tsc** until it is updated, because `SellerSituation` no longer has workshop/online/company and `kindForSituation` now takes a third argument and can return `null`. The wizard must:
   - remove the workshop/online/company branches
   - call `kindForSituation(sit, sit==='shop' ? coAct : null, providerType)`, and skip `set_seller_kind` when it returns `null`
   - add the activity chips under the shop card (محل / شركة تجارية / وكيل وموزّع / مصنع), defaulting to retail_shop only for a new seller
   - show the «المحفوظ حالياً» note for old activities
2. Wizard copy: the «حتى أول عرض ترسله…» subtitle, the employee warning about team invitations, «لدي محل أو شركة», and removal of the KIND_LOCKED branch.
3. Use `sellerLocationDone` for the resume step and the profile-completion check (city is enough for an agent).
4. Use `hasCompanyActivity` / the old-value labels in the app's SellerKindPicker (no «مطلوب» for workshop/online_store/dealer).
5. BuyerPhoneForm role card: «أبيع» plus the three-situation subtitle in ar/en/ur, and the «تبيع مواد أو تسعّرها؟» switch line.
6. The app register screen should open `/contact?topic=…` instead of mailto (#56).
7. JoinSupplier's CR soft-launch wording and the «ما تبيعه» wording, wherever the app shows them.

**Files changed:**
- C:\dev\taseerak\src\lib\sellers.ts
- C:\dev\taseerak\src\lib\supplierPacks.ts
- C:\dev\taseerak\src\app\(dashboard)\onboarding\SellerWizard.tsx
- C:\dev\taseerak\src\app\(dashboard)\onboarding\page.tsx
- C:\dev\taseerak\src\components\shared\SellerKindPicker.tsx
- C:\dev\taseerak\src\components\auth\PhoneOtpForm.tsx
- C:\dev\taseerak\src\app\(auth)\login\page.tsx
- C:\dev\taseerak\src\app\(auth)\register\page.tsx
- C:\dev\taseerak\src\app\(dashboard)\contractor\rfq\quick\page.tsx (askToSignUp, plus two imports)
- C:\dev\taseerak\src\components\public\JoinSupplier.tsx
- C:\dev\taseerak\src\components\public\PricesComingSoon.tsx

---

I finished WP-13. Migrations 308, 309 and 310 are applied to the live DB, and each run printed "no exception?". The E2E run reports **`E2E: 117 passed, 0 failed |`**. routing_coverage.sql reports `specialties tested: 136 | reach >=1 supplier: 135 | reach nobody: 1 | expected<>notified: 0`. tsc --noEmit --skipLibCheck printed no errors. Nothing is committed or pushed.

Before editing I pulled the live definition of every function I touched (pg_get_functiondef) and only extended it.

**308 — `C:\dev\taseerak\supabase\migrations\308_loss_notice_fixes.sql`**
- **#8:** when the buyer declines an offer and no other offer is chosen yet, the notice now says «لم يقبل المشتري عرضك» / «لم يقبل المشتري عرضك على «…»، ولم يختر عرضاً آخر بعد.». The type stays `offer_rejected`, with `data.kind='declined'`, `rfq_ref`, `item_name` and `item_count`. Building the "lost" notice moved into a shared function, `notify_offer_lost(offers)`.
- **#24:** new column `offers.loss_noticed_at`. It marks an offer that already has its loss stats and lost notice, so the notice is never sent twice.
  - `offers_loss_stats` sets it on a real loss, protects it from client writes, and has a backfill mode (`app.loss_backfill`).
  - A new helper, `notify_prior_declined_losses(rfq)`, is called at the end of `accept_offer` and `finalize_rfq_awards`. Offers declined before the award now get rank, price band and reasons, plus the "lost" notice.
  - Existing rejected offers on requests that are no longer open were stamped, so they get no late notice.
  - The helper functions are revoked from all clients.
- **#50:** the new-offer notice now counts a material as priced when its `total` > 0, and falls back to `unit_price` > 0.
- **#51:** for a single-material offer, `submit_price_reduction` now scales the unit price by the same ratio as the line prices (from `offers.unit_price`, else `item_prices[0].unit_price`, else null). It no longer folds installation into the unit price.

**309 — `C:\dev\taseerak\supabase\migrations\309_admin_account_guards.sql`**
- **#2:** new column `profiles.closed_at`. `delete_my_account` and `admin_close_account` set it, and accounts closed earlier are found by their deleted.invalid sign-in address (none exist today). Clients can't write it, because profiles uses column-level update grants.
- **#25:** `admin_close_account` now refuses an admin account with error `admin_target` (code 42501, hint ADMIN_TARGET), returns `not_found` for an unknown user, and writes an audit row.
- **#29:** new `admin_set_seller_kind(p_user, p_kind, p_activity default null, p_note default null)`.
  - Requires admin with aal2, through `is_admin()`.
  - Refuses closed accounts. Workshop and online store are not accepted.
  - An independent seller keeps his broker or price_agent subtype. For a company with no activity given, it keeps the current activity, else uses retail_shop.
  - It closes the seller's pending kind request: approved if the request asked for that kind, else rejected.
  - It writes an audit row and sends the seller an `announcement` notice with `data {kind:'seller_kind', status:'set', to, note, request_id}`.
  - Returns `{ok, provider_type, from, request_status}`.
- **#48:** `admin_set_sms_down` and `admin_set_cr_enforce` now write audit rows.
- **#35:** kind notices now use the UI labels «وسيط تسعير» / «محل أو شركة», through a new `seller_kind_label_ar()`.
  - `admin_decide_seller_kind` now adds `status` (approved/rejected), `to` and `note` to `data`, puts the admin's note after the standard sentence, and writes an audit row.
  - The admin alert sent by `request_seller_kind_change` uses the same labels.

**310 — `C:\dev\taseerak\supabase\migrations\310_seller_kind_legacy.sql`**
- **#23:** `set_seller_kind` and `request_seller_kind_change` now refuse `workshop` and `online_store`. Existing profiles and pending requests with those values become `retail_shop`; the live DB has 0 such rows today. The profiles check constraint still allows the two values, so old data can't break anything.

**`C:\dev\taseerak\src\lib\notifText.ts`**
- A `declined` template (title and body in ar/en/ur), plus a version for company team members.
- A `seller_kind` title and body, built from `status`, `to` and `note`.
- The old title 'لم يُقبل عرضك' is no longer mapped to `not_selected`. Notices written before 308 now show their stored text.

**`C:\dev\taseerak\supabase\tests\e2e_deal_flow.sql`** — new checks:
- **#8:** a declined offer gets the declined notice and no loss stats.
- **#24:** after `accept_offer`, the declined offer gets rank 2 of 2, band 5-10, the buyer's reasons and the "lost" notice, and the supplier can't change the marker.
- **#35:** the decision notice uses the labels and carries status/to.
- **#23:** `set_seller_kind('company','workshop')` returns `bad_activity`.
- **#29:** a non-admin is refused. An admin call changes the kind, sends the notice, writes the audit row and approves the pending request.
- **#48:** both switches write audit rows.
- **#25:** closing an admin account fails with `admin_target`.
- **#2:** closing an account sets `closed_at` and writes an audit row.

**Skipped**
- The optional 311 (the `provider_type` column in `profiles_public` for #6, and the `edit_rfq` server-side re-detection) wasn't assigned to me.
- Blocking unban, set-password and reset-link on a closed account (#2) is done in the routes by the admin package; the column now exists for it.

**What the mobile app must mirror**
- Run `npm run sync-shared` to pick up `notifText.ts`.
- Never send `workshop` or `online_store` to `set_seller_kind` or `request_seller_kind_change`; the server now returns `bad_activity` / `bad_kind`.
- If the app has admin screens, use `admin_set_seller_kind`, and treat `profiles.closed_at` as "closed", not "suspended".
- Handle the new notice kind `declined` (it uses the shared template) and `seller_kind` notices (data has `status` and `to`).

