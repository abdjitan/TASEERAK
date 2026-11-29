# تسعيرك: المراجعة الموحّدة (2026-11-29)

## 1) ملخص للمالك

**عن سؤالك «أخليها لحتى الناس تسجّل وبعدين نفتحها؟»:** ما عرفت بالضبط شو قصدك، فرح جاوب على الاحتمالين:

- **إذا قصدك خيار الورش والمتجر الإلكتروني:** نعم، فكرة منيحة تخليه مسكّر للآن. بس في شرط: لازم نشيل الكلام اللي لسا بيوعد فيه. شاشة التسجيل برقم الجوال لسا مكتوب عليها «أبيع / أصنع / أركّب… ورشة وحِرفي… متجر إلكتروني»، على الموقع وعلى التطبيق. وفي ناس انحفظوا كورشة أو متجر، وهدول عم يطلع عندهم نوع الحساب فاضي.
- **إذا قصدك فرض السجل التجاري:** كمان منطقي تخليه مطفي لحتى يسجّلوا الناس، وبعدين تشغّله من لوحة الإدارة. بس صفحة «المستندات» بالإعدادات وصفحة «انضم كمورد» لسا بيقولوا إن السجل «مطلوب للتسعير». هاد بيخوّف المحلات وبيعاكس الإطلاق الهادي.

**الوضع العام:** الأساس قوي. صفحة الطلب السريع ماشية على قواعدك (لا وحدات للمشتري المنزلي، اختيار التركيب والتوصيل إجباري، أسعار شاملة الضريبة، هوية المشتري مخفية). الصلاحيات وحماية الإدارة سليمة، وكل دوال قاعدة البيانات اللي بيناديها الموقع والتطبيق موجودة. المشاكل كلها بالطرق الجانبية حوالين الصفحة الرئيسية.

**أهم 10 مشاكل:**

1. **المعالج بيحفظ كل «عندي محل أو شركة» كمحل تجزئة.** وإذا كان الحساب مسجّل من قبل كشركة أو وكيل، بيقلبه لمحل بمجرد ما يضغط «التالي». النتيجة إنه بيخسر درجة «شركة» وبتوقف توصله طلبات الشركات بدون ما حدا ينتبه.
2. **حساب مغلق نهائياً بيطلع بالإدارة «موقوف» بس.** وفي زر «تفعيل الحساب» بيرجّعه حساب شغّال، وهاد بيكسر الحذف حسب نظام حماية البيانات (PDPL).
3. **تعديل اسم المادة بطلب من بند واحد:** بيمسح كل العروض، وبيبعت الطلب لموردين التخصص القديم (مثلاً بتغيّر «أسمنت» لـ«كابل»، بيروح الطلب لموردين الأسمنت).
4. **طلب «استلام من المورد»:** المورد عم ينقال له «وصّل وحدّد موعد التوصيل»، والمشتري عم ينقال له «استلم من المحل».
5. **المورد بيسعّر بوحدة غير وحدة المشتري** (مثلاً بالكرتون والمشتري طالب بالحبة): أمر الشراء والفاتورة الضريبية بيطلعوا «السعر × الكمية» بالوحدة الغلط، والأرقام ما بتركب.
6. **أكثر نوع طلب شائع (طلب سريع من بند واحد):** المشتري ما بيشوف سعر الوحدة ولا مقارنة متوسط السوق، وتنبيه «أعلى من ميزانيتك» ممكن يطلع غلط.
7. **إشعار «لم يُقبل عرضك»** بيقول للمورد «اختار المشتري مورداً آخر» وهو ما اختار حدا. والعروض اللي انرفضت قبل الترسية ما بتاخد ترتيب ولا سبب أبداً.
8. **شاشة التسجيل** بتوعد بورش وحِرفيين ومتاجر إلكترونية، والمعالج بيقول «تقدر تغيّر النوع حتى أول صفقة» مع إن القفل الحقيقي بيصير عند أول عرض.
9. **وسيط التسعير اللي حط المدينة بس** بيضل يطلع له «أكمل ملفك لتصلك الطلبات» للأبد. وقائمة المورد بتتغيّر من صفحة لصفحة: الفروع والفريق بيختفوا بس بصفحة «عروضي».
10. **طلبات جدول الكميات (المشاريع)** ما بتطلب اختيار التوصيل أو الاستلام، ولا «بدون تركيب».

**الأولوية بعدهم:** تطبيق الجوال عم يطلب من قاعدة البيانات عمود `provider_type` مش موجود بالـ view تبعه، فممكن ما يطلع للمشتري ولا عرض. لازم نتأكد منه على القاعدة الحية، لأن اتصال Supabase كان مقطوع وقت المراجعة. والتطبيق كمان بيتخطّى «ليش اخترت هالعرض» من صفحة تفاصيل العرض.

---

## 2) جدول النتائج (بعد التحقق ودمج المكرر)

V = تحققت منه بنفسي بالكود بهالجولة. P = مذكور عند أكتر من مراجع وأدلته متسقة، بس ما فتحت الملف بنفسي.

| # | الخطورة | المشكلة | الملف:السطر | الجهة | الحل | V/P |
|---|---|---|---|---|---|---|
| 1 | high | المعالج بيحفظ كل محل أو شركة كـ retail_shop وبيكتب فوق النشاط الموجود، فبتنزل الدرجة | src/lib/sellers.ts:106-130; onboarding/SellerWizard.tsx:56,90-113 | both | يحافظ على provider_type الموجود من نوع شركة، وما ينادي set_seller_kind إذا ما تغيّر النوع. يرجّع اختيار نشاط بضغطة وحدة (محل / شركة تجارية / وكيل وموزّع / مصنع) | V |
| 2 | high | الحساب المغلق بيبيّن «موقوف»، و«تفعيل الحساب» بيفك الحظر عنه بنظام الدخول. وأدوات كلمة المرور شغّالة عليه | admin/users/[id]/page.tsx:152-161,258-260; api/admin/action/route.ts:52-61; mig 170 | both | علامة إغلاق (profiles.closed_at أو بريد deleted.invalid): تخفي الأزرار، والسيرفر يرفض set_banned(false) و set_password و reset-link | P |
| 3 | high | تغيير اسم المادة بيحتفظ بالقطاع والتخصص القديمين، وبيمسح العروض، وبيوجّه الطلب غلط | contractor/rfq/[id]/page.tsx:722 | both | يعيد كشف القطاع والتخصص (detectSubCategory أو منتقي القسم)، أو يخلي الاسم للقراءة بس ويوجّه لـ«اطلب مجدداً» | V |
| 4 | high | وحدة المورد المخصصة بتنحفظ مع كمية المشتري، فأمر الشراء والفاتورة بيطلعوا خطأ | supplier/dashboard/rfq/[id]/page.tsx:1014,2563-2590; contractor/rfq/[id]/page.tsx:2130; offer/[offerId]/page.tsx:447; orders/[id]/page.tsx:314,337; mig 177 award_rfq_item | both | حقل price_unit منفصل، ويضل unit = وحدة المشتري. ممنوع ضرب سعر وحدة المورد بكمية المشتري | P |
| 5 | high | طلب سريع ببند واحد: offers.unit_price دايماً null، والمشتري بيقرأه، فسعر الوحدة والسوق والميزانية بيطلعوا خطأ | supplier rfq page:638,1025; contractor/rfq/[id]/page.tsx:780,2085,2102-2115; offer page:179,430 | both | fallback لـ item_prices[0].unit_price، وتعريف واحد لـ«متعدد البنود» على الجهتين | P |
| 6 | high (يحتاج تأكيد على القاعدة الحية) | التطبيق بيطلب provider_type من profiles_public (مش موجود بـ 287)، فممكن يفشل استعلام العروض بصمت | taseerak-mobile/src/lib/rfqDetail.ts:8,32-34 | app | يشيل العمود (أو 308 يضيفه)، ويعالج الخطأ | V (العمود موجود بالاستعلام) |
| 7 | high | شاشة «أبيع / أصنع / أركّب» بتوعد بورش وحِرفي ومتجر إلكتروني، وكمان تلميح صفحة الدخول | PhoneOtpForm.tsx:27,40,53; login/page.tsx:355; mobile BuyerPhoneForm.tsx:316-317 | both | نص يطابق الحالات الثلاث بالعربي والإنجليزي والأردو | V |
| 8 | high | الإشعار العادي لرفض العرض بيقول إنه انختار مورد آخر | mig 299:190-195; notifText.ts:241,325-327,528 | both | نوع إشعار 'declined' بنص خاص فيه، وما يرتبط بـ not_selected | V |
| 9 | medium | المورد بصفقة الاستلام بتطلع له خطوات التوصيل (ما في pickup prop) | supplier/dashboard/rfq/[id]/page.tsx:2051-2062 | web | يمرّر pickup={rfq.delivery_required===false} و pickupPlace | V |
| 10 | medium | زر وتأكيد «تأكيد التسليم» ونص الخطوة التالية بصفقة الاستلام | DealProtection.tsx:298-317; supplier/deals/page.tsx:41-42 | web | صياغة خاصة بالاستلام | P |
| 11 | medium | dealStage وملصقات «مكان التسليم» و«أسرع توصيل» ما بتعرف عن الاستلام | lib/dealStage.ts; offer page:376; lib/awardReasons.ts:18 | web | علم pickup، ونصوص «الموقع» و«أسرع تجهيز» | P |
| 12 | medium | جدول الكميات/المشاريع: ما في اختيار إجباري للتوصيل، ولا install_declined | contractor/project/new/page.tsx:132,912,939,1593 | web | نفس قواعد صفحة الطلب السريع | P |
| 13 | medium | الضيف بينقال له «سجّل برقم جوالك» وبيوصل لنموذج إيميل وكلمة سر، و guest=1 ما حدا بيبنيه | contractor/rfq/quick/page.tsx:573-579; register/page.tsx:215,423 | web | يروح على /login?m=phone&next=…guest=1 لما BUYER_PHONE_LOGIN شغّال | P |
| 14 | high | وسيط تسعير بالمدينة بس، فبيطلع له «أكمل ملفك لتصلك الطلبات» للأبد | SellerWizard.tsx:163-181; supplier/dashboard/page.tsx:694,752,944 | web | قاعدة موقع وحدة: للوسيط المدينة بتكفي، وللباقي المدينة ودبوس على الخريطة | P |
| 15 | medium | المعالج بيقول «حتى أول صفقة» والسيرفر بيقفل عند أول عرض، وفرع KIND_LOCKED ميّت | SellerWizard.tsx:222,106-108 | both | «حتى أول عرض ترسله…» | V |
| 16 | medium | الموظف اللي بيكمّل كمحل وبيبعت عرض ما بيقدر يقبل دعوة الفريق بعدين | SellerWizard.tsx:230,276-281; mig 124 | both | تحذير واضح، ولاحقاً نسمح بالضم إذا كل عروضه قبل الترسية | P |
| 17 | medium | getNav: بس صفحة deals بتمرّر providerType، فالقائمة بتتغيّر بين الصفحات | lib/nav.ts:47-61; supplier/deals/page.tsx:145 | web | AppShell يقرأ provider_type مرة وحدة ويمرّره لكل صفحة | V |
| 18 | medium | الإعدادات وصفحة «انضم كمورد» بيقولوا السجل مطلوب للتسعير، بعكس 305 | settings/page.tsx:56,80,104,1313; public/JoinSupplier.tsx:101-105 | web | النص حسب my_pricing_gate | V |
| 19 | medium | شارة القائمة بتعدّ الطلبات الصغيرة | components/shared/navBadges.ts:61-68 | web | تستثني r.small، ونفس فلاتر لوحة التحكم | V (ما في أي فلترة small) |
| 20 | medium | «ما عندي» بتبويب الطلبات الصغيرة ما بيشيل البطاقة، و«تراجع» بيرجّعها للقائمة الرئيسية | supplier/dashboard/page.tsx:489-532,1038 | web | يحدّث smallRfqs بالاتجاهين | P |
| 21 | medium | التطبيق: «اختر هذا العرض» من صفحة التفاصيل بدون أسباب الاختيار | mobile src/app/rfq/[id]/offer/[offerId].tsx:136-153 | app | ChipsConfirm و saveAwardReasons قبل accept_offer | P |
| 22 | medium | التطبيق: نسخة المعالج بثلاث خيارات لازم تكون داخلة بالبناء القادم (المراجع قال إنها مش commit) | mobile src/shared/sellers.ts, components/onboarding/SellerWizard.tsx | app | تأكيد الـ commit و sync-shared قبل البناء | P |
| 23 | medium | البائع المحفوظ كـ workshop/online_store: نشاطه فاضي و«مطلوب: اختر» | lib/sellers.ts:87-100; SellerKindPicker.tsx:119; onboarding/page.tsx:165 | both | تسمية legacy، أو migration يحوّلهم لـ retail_shop، وset_seller_kind يرفض هالقيمتين | V (hasActivity) |
| 24 | medium | العرض المرفوض قبل الترسية ما بياخد ترتيب ولا سبب | mig 299:87-100,187-193; accept_offer (177), finalize (191) | db | helper ينحسب بعد الترسية للمرفوضين من قبل، ويبعت إشعار «lost» | P |
| 25 | medium | reset-link و close-account بيشتغلوا على حسابات الإدارة | api/admin/reset-link/route.ts:15-33; api/admin/close-account; admin_close_account | both | يرفض role='admin' (403) | V (reset-link) |
| 26 | medium | رابط إعادة كلمة المرور لحسابات الجوال بلا فايدة (بريد placeholder) | api/admin/reset-link/route.ts:19-25 | web | البريد @phone.taseerak.com يُعامَل كـ no_email، والزر بيختفي | V |
| 27 | medium | عرض الدعم بيقرأ auth.banned_until بس، وبيقرأ cr_number (العمود غلط) | admin/users/[id]/support/page.tsx:77,233,246 | web | p.banned_until و ban_reason و commercial_registration | V |
| 28 | medium | «فتح المحادثة» للأدمن بيبيّن صندوق كتابة بيفشل دايماً | messages/page.tsx:262-274,606-613 | web | للأدمن اللي مش طرف: للقراءة فقط | P |
| 29 | medium | تغيير نوع البائع يدوياً من الإدارة: بلا تدقيق ولا إشعار، والطلب المعلّق بيضل stale | admin/page.tsx:1414-1430; admin/users/[id]/page.tsx:144-151,374-378 | both | RPC admin_set_seller_kind | P |
| 30 | medium | عنوان «تخصصاتي» وكلمة «تخصصك» بدل «ما أبيعه / ما أسعّره» | supplier/specialties/page.tsx:24-61; supplier rfq page:1171,1633,2199,2279,3124; SellSettingsSheet.tsx:168,322; register:86; PricesComingSoon.tsx:34 | web | اسم واحد بكل مكان | P |
| 31 | medium | أسباب الإخفاء مكررة بصياغتين، وصفحة الطلب بتخزّن النص المترجم | supplier/dashboard/page.tsx:73-80; supplier rfq page:3120-3127,1146 | web | DISMISS_REASONS مشترك، ويتخزّن r.ar | P |
| 32 | medium | مقارنة الميزانية عند المشتري بين وحدات مختلفة | contractor/rfq/[id]/page.tsx:1730-1736 | web | يتخطّى الحكم إذا اختلفت الوحدة | P |
| 33 | medium | مواصفات أمر الشراء بيتغيّر معناها حسب طريقة الاختيار | orders/[id]/page.tsx:313-314,337,650,670 | web | يبيّن المطلوب والمعروض معاً | P |
| 34 | medium | الضمان ومواصفات المورد مخفيين بطلب البند الواحد | contractor/rfq/[id]/page.tsx:2121,1714 | web | يعرض item_prices[0].warranty/spec/attachment | P |
| 35 | medium | نص إشعار تغيير النوع («بائع مستقل / منشأة») غريب عن الواجهة، وما في قالب | mig 305:189-194; notifText.ts | both | تسميات الواجهة، وقالب seller_kind | P |
| 36 | low | «مشترٍ» بصفحة الحسابات بالإدارة | admin/accounts/page.tsx:68 | web | «مشتري» | V |
| 37 | low | «بدون تركيب» بيختفي عند المشتري بعد الإرسال | contractor/rfq/[id]/page.tsx:1601 | web | «· بدون تركيب» | P |
| 38 | low | نموذج التعديل بيبيّن الوحدات للمشتري المنزلي | contractor/rfq/[id]/page.tsx:1195-1200 | web | يخفيها لما home | P |
| 39 | low | تحويل التسجيل بيضيّع ?role=supplier (لما يشتغل PHONE_OTP) | register/page.tsx:215 | web | يحوّلها لـ as=seller ويحافظ على next و ref | P |
| 40 | low | نسبة الفوز برقمين مختلفين | supplier/dashboard/page.tsx:596,1348,1401-1458 | web | مصدر وحيد my_win_stats | P |
| 41 | low | الإيقاف والنطاق بيبيّنوا بس بعد ما يكتب كل العرض | supplier rfq page:1051-1058 | web | فحص مسبق عند فتح الصفحة | P |
| 42 | low | صفحة الفريق بتبعت تغيير النوع للدعم | supplier/team/page.tsx:133-138 | web | <KindChangeRequest to="company"/> | P |
| 43 | low | باقة «ورشة نجارة وأثاث» | lib/supplierPacks.ts:286 | both | «أثاث وأبواب خشب» | V |
| 44 | low | فروع workshop/online ميّتة بالمعالج | SellerWizard.tsx:4,96-100,208-215,288 | both | حذف | P |
| 45 | low | FEATURES.livePrices ما حدا بيقرأه | lib/features.ts:16; nav.ts:57; supplier/dashboard/page.tsx:704,819,1573 | web | يوصلوه أو يحذفوه | P |
| 46 | low | الإدارة بتطلع كـ «مورد»، والنوع legacy بيطلع «وسيط تسعير» | admin/page.tsx:295,1290,1415; users/[id]/page.tsx:370-378 | web | فرع «إدارة» وخيار معطّل للقيمة الحالية | P |
| 47 | low | بريد placeholder بيبيّن مؤكداً بالقائمة وبالـ CSV | api/admin/action/route.ts:24-35; admin/page.tsx:296,534,1346; support page:240 | web | null لـ @phone.taseerak.com | P |
| 48 | low | مفاتيح SMS-down و CR-enforce بلا audit | mig 282, 305 | db | insert audit_logs | P |
| 49 | low | edge function «admin» قديمة، و admin_set_subscription مش موجودة | supabase/functions/admin; admin/page.tsx:154,255,1440 | both | حذف وإلغاء نشر، وإزالة الـ select | P |
| 50 | low | إشعار العرض الجديد بيعدّ المُسعّر حسب unit_price | mig 275:103-106 | db | total>0 | P |
| 51 | low | submit_price_reduction بيكتب unit_price شامل التركيب | mig 266:101-109 | db | null أو من item_prices[0] | P |
| 52 | low | award_reason_note ميّت | mig 299; awardReasons.ts:32 | both | يجمعوه عند اختيار «أخرى» أو يحذفوه | P |
| 53 | low | التطبيق: العنوان بلغة المشتري، والعنوان بيضيع بالاستلام | mobile rfq/quick.tsx:918,923 | app | لاحقة عربية دايماً، والعنوان يتحفظ | P |
| 54 | low | التطبيق: askFeedback('award') بأول اختيار | mobile ItemAwards.tsx:157 | app | ينتقل لبعد finalize | P |
| 55 | low | التطبيق: ما في «احذف كل المنتهية» | mobile contractor/requests.tsx | app | نفس منطق الويب | P |
| 56 | low | mailto بدل /contact بالتسجيل | register/page.tsx:73,498,594; mobile register.tsx:417,467 | both | /contact?topic=… | P |
| 57 | low | لهجة: «ما عندي» بالدashboard، ورسالة دعوة الموردين فيها لهجة وإيموجي، و«عندي» مقابل «لدي» بالمعالج | supplier/dashboard/page.tsx:1181; lib/discovery.ts:331; sellers.ts:108 | web | فصحى، و«لدي» بعد موافقة المالك | P |

ما حذفت شي كنتيجة كاذبة بشكل صريح. البند 6 بيحتاج تأكيد على القاعدة الحية (MCP مقطوع).

---

## 3) خطة التنفيذ (حزم متوازية، ما في ملف بحزمتين)

**اتفاق مشترك قبل البدء:** اسم الحقل الجديد بـ item_prices هو `price_unit` (وحدة سعر المورد)، و`unit` بيضل وحدة المشتري. والعلم `pickup = rfq.delivery_required === false`.

### WP-1 صفحة طلب المشتري
- **الملف:** `src/app/(dashboard)/contractor/rfq/[id]/page.tsx`
- **البنود:** #3 (إعادة كشف القطاع والتخصص بـ doSaveEdit، أو جعل الاسم للقراءة فقط)، #38، #37، #5 (fallback لـ item_prices[0].unit_price للسعر والسوق والميزانية، وتعريف isMulti موحّد)، #32، #34، وعرض price_unit من #4.

### WP-2 صفحة العرض وحالة الصفقة وأسباب الاختيار
- **الملفات:** `contractor/rfq/[id]/offer/[offerId]/page.tsx`، `src/lib/dealStage.ts`، `src/lib/awardReasons.ts`
- **البنود:** #11 (pickup بـ dealStage و«الموقع» و«أسرع تجهيز»)، #5 (صف سعر الوحدة)، #4 (عرض price_unit)، #37 (بقائمة البنود)، #52 إذا تقرر جمع الملاحظة.

### WP-3 أمر الشراء والفاتورة
- **الملف:** `contractor/orders/[id]/page.tsx`
- **البنود:** #4 (الكمية بوحدة المشتري وسعر الوحدة بـ price_unit، بلا ضرب مضلل)، #33.

### WP-4 صفحة تسعير المورد
- **الملف:** `supplier/dashboard/rfq/[id]/page.tsx`
- **البنود:** #9، #4 (يكتب price_unit ويخلي unit=it.unit، ويكتب unit_price للبند الواحد أو يتركه للـ fallback)، #41، #31 (يستورد DISMISS_REASONS من ملف مشترك جديد `src/lib/dismissReasons.ts` تنشئه هالحزمة)، و#30 للنصوص بهالملف.

### WP-5 الصفقة (المكوّن المشترك) وقائمة الصفقات
- **الملفات:** `src/components/shared/DealProtection.tsx`، `supplier/deals/page.tsx`
- **البنود:** #10. لازم يتنسّق مع WP-7 لأن deals بيمرّر providerType: WP-5 بيشيل الـ opts بعد ما يجهز WP-7.

### WP-6 لوحة المورد والشارات
- **الملفات:** `supplier/dashboard/page.tsx`، `src/components/shared/navBadges.ts`
- **البنود:** #19، #20، #40، #14 (قاعدة الموقع بجهة اللوحة)، #45 (التلميح)، #57 «ما عندي» تصير «ليس لدي»، و#31 (DISMISS_REASONS ينتقل لـ `src/lib/dismissReasons.ts`، يستورده بس).

### WP-7 القائمة والأعلام
- **الملفات:** `src/lib/nav.ts`، `src/components/shared/AppShell.tsx`، `src/lib/features.ts`
- **البنود:** #17 (AppShell يقرأ provider_type عبر acting_uid ويطبّق singleShop وتسمية «ما أسعّره»)، #45.

### WP-8 معالج البائع والأنواع
- **الملفات:** `onboarding/SellerWizard.tsx`، `onboarding/page.tsx`، `src/lib/sellers.ts`، `src/components/shared/SellerKindPicker.tsx`، `src/lib/supplierPacks.ts`
- **البنود:** #1، #14 (جهة المعالج)، #15، #16، #23، #43، #44، #57 («لدي» إذا وافق المالك).

### WP-9 التسجيل والدخول والضيف
- **الملفات:** `src/components/auth/PhoneOtpForm.tsx`، `(auth)/login/page.tsx`، `(auth)/register/page.tsx`، `contractor/rfq/quick/page.tsx` (askToSignUp بس)، `src/components/public/JoinSupplier.tsx`، `src/components/public/PricesComingSoon.tsx`
- **البنود:** #7، #13، #39، #56، #18 (JoinSupplier)، #30 (register:86 و PricesComingSoon).

### WP-10 إعدادات المورد وصفحاته
- **الملفات:** `settings/page.tsx`، `supplier/specialties/page.tsx`، `supplier/team/page.tsx`، `src/components/supplier/SellSettingsSheet.tsx`، `src/lib/discovery.ts`
- **البنود:** #18 (docsSub حسب my_pricing_gate)، #30، #42، #57 (رسالة الدعوة).

### WP-11 جدول الكميات
- **الملف:** `contractor/project/new/page.tsx`
- **البنود:** #12.

### WP-12 الإدارة
- **الملفات:** `admin/accounts/page.tsx`، `admin/page.tsx`، `admin/users/[id]/page.tsx`، `admin/users/[id]/support/page.tsx`، `api/admin/reset-link/route.ts`، `api/admin/close-account/route.ts`، `api/admin/action/route.ts`، `src/components/admin/ResetLinkButton.tsx`، `messages/page.tsx`، و`supabase/functions/admin/` (حذف)
- **البنود:** #36، #2 (واجهة وسيرفر)، #25، #26، #27، #28، #29 (ينادي admin_set_seller_kind)، #46، #47، #49.

### WP-13 قاعدة البيانات والإشعارات
- **الملفات:** `supabase/migrations/308+`، `src/lib/notifText.ts`، `supabase/tests/e2e_deal_flow.sql`
- **308_loss_notice_fixes.sql:** فرع `not v_lost` بـ notify_supplier_offer_status يصير بنص «لم يقبل المشتري عرضك… ولم يختر عرضاً آخر بعد» ونوع 'declined' (#8). وhelper لحساب loss_* للمرفوضين من قبل، يناديه accept_offer و finalize_rfq_awards مع إشعار lost (#24). وعدّ المُسعّر بـ total>0 (#50). وتصحيح submit_price_reduction (#51).
- **309_admin_account_guards.sql:** profiles.closed_at يضبطه delete_my_account و admin_close_account، و admin_close_account يرفض role='admin' (#2، #25). وRPC جديد admin_set_seller_kind (audit، إشعار، إغلاق الطلب المعلّق) (#29). وaudit لـ admin_set_sms_down و admin_set_cr_enforce (#48). ونص إشعار 305 بتسميات الواجهة (#35).
- **310_seller_kind_legacy.sql:** set_seller_kind يرفض workshop و online_store، والصفوف الموجودة تتحوّل لـ retail_shop (أو تنترك مع تسمية legacy حسب قرار المالك) (#23).
- **اختياري 311:** عمود provider_type مقنّع بـ profiles_public إذا ما انشال من التطبيق (#6). وedit_rfq يعيد كشف التخصص على السيرفر (احتياط لـ #3).
- **notifText.ts:** قالب 'declined' (ومعه نسخة observer) وقالب 'seller_kind'، ونشيل ربط «لم يُقبل عرضك» بـ not_selected.
- **الاختبار:** فحوصات جديدة بـ e2e_deal_flow.sql لـ #8 و#24 و#25، ونشغّله قبل النشر.

### WP-14 تطبيق الجوال (C:\dev\taseerak-mobile)، جلسة التطبيق
- **إلزامي:**
  - #6: يشيل provider_type من SUPPLIER_COLS ويعالج الخطأ.
  - #22: يتأكد إن المعالج الثلاثي داخل بالـ commit وبالبناء.
  - #7: BuyerPhoneForm:316-317.
  - #21: أسباب الاختيار من offer/[offerId].tsx.
  - #53، #54، #55، #56.
- **مرآة لتغييرات الويب:**
  - بعد WP-8 و WP-13: `npm run sync-shared` (sellers.ts و supplierPacks.ts و dealStage و awardReasons و notifText و dismissReasons).
  - نص المعالج «حتى أول عرض».
  - تمرير pickup لـ DealProtection عند المورد.
  - قاعدة الموقع الموحّدة للوسيط.
  - عرض price_unit و install_declined وfallback سعر البند الواحد بشاشات المشتري.
  - استثناء الطلبات الصغيرة من الشارة.
  - «ما أبيعه / ما أسعّره».
  - نص السجل حسب my_pricing_gate.

### الترتيب
1. WP-13 (308-310) و WP-14 #6 أولاً، لأنهم قاعدة بيانات وخطر صامت.
2. باقي الحزم بالتوازي.
3. WP-5 بيشيل opts من deals بعد WP-7.
4. بعدين tsc و `npm run build` و e2e، ونشر redesign:main، ونبعت رسالة لجلسة التطبيق بقائمة المرآة.

ما عدّلت أي ملف. اتصال Supabase كان مقطوع، فكل الدوال تحققت منها من ملفات الـ migrations بس.