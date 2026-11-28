# دراسة تجربة المورد في تسعيرك: 9 موردين افتراضيين وخطة إعادة تصميم جذرية

> للمالك (بالعربي) + قسم تنفيذ للمهندسين (بالإنجليزي). المستودع: `C:\dev\taseerak` (قراءة فقط).
> **التحقق:** راجعت بنفسي أهم الادعاءات في الكود (موثّقة بـ ✔). الباقي اعتمدت فيه على مراجع الملفات التي ذكرها الموردون، وهي متسقة مع ما فحصته. حذفت كل ادعاء لم أجد له أثراً.

---

## 1. الملخص التنفيذي

### الدرجات (من 10)
| المورد | النوع | الدرجة |
|---|---|---|
| أبو صالح، 58 | محل عدد وخردوات صغير، يقرأ ببطء | 4.2 |
| عمران، 34 | عامل باكستاني في محل سباكة وكهرباء، يستخدم الأردية | 4.5 |
| حسن، 45 | ورشة نجارة وأثاث | 4.5 |
| ماجد، 27 | وسيط تسعير بلا محل | 5.0 |
| وليد، 38 | محل مكيفات وسخانات مع التركيب | 5.2 |
| فيصل، 40 | موزّع كبير (أسمنت وحديد) مع فريق وفروع | 5.5 |
| عبدالله، 50 | تاجر جملة بلاط وأدوات صحية | 5.5 |
| خالد، 47 | محل مواد بناء عام وكبير | 5.5 |
| نورة، 29 | متجر إلكتروني جديد، غير مسجّلة في الضريبة | 6.4 |
| **المتوسط** | | **5.1 / 10** |

أضعف المراحل عند الجميع: **التسجيل** (3–4 عند الصغار)، و**تسعير الطلب** (4–5)، و**الإعدادات والتحكم** (4–4.5). المورد البسيط يحصل على تجربة أصعب بكثير مما يحصل عليه المشتري.

### أهم 5 أسباب تجعل المورد يترك التطبيق
1. **التسجيل بالإيميل وكلمة مرور معقّدة ورابط تفعيل.** المشتري يدخل برقم جواله، أما المورد فلا ✔. أغلب أصحاب المحلات لا يستخدمون الإيميل. وإذا كتب المورد رقمه في صفحة الدخول يُنشأ له **حساب مشتري** دون أن ينتبه ✔.
2. **حواجز عند لحظة أول تسعير.** يطلب منه السجل التجاري بالرقم الموحد الذي يبدأ بـ7 (كثيرون يعرفون رقم 1010 القديم فقط)، ثم توثيق الإيميل **بعد** أن يكتب كل الأسعار. هذه أعلى لحظة حماس عنده، وفيها يغلق التطبيق.
3. **نموذج التسعير طويل ويسأل الأسئلة نفسها في كل مرة.** التوفّر ومدة التوصيل وتكلفته والضريبة ومصدر السعر والتركيب كلها تبدأ فارغة في كل طلب ✔، والأخطاء تظهر واحداً بعد واحد.
4. **لا يتحكم بما يصله.** لا يوجد زر إيقاف مؤقت ✔، ولا نطاق توصيل يحدده المورد (المنطقة يقيّدها المشتري فقط ✔)، و**خانة الحد الأدنى للطلب موجودة في الإعدادات وتُحفظ لكن لا تعمل** ✔. فتصله طلبات صغيرة وبعيدة، ويفقد ثقته بالتطبيق.
5. **«ماذا تبيع؟» متاهة.** ثلاثة مستويات (قسم ← قائمة ← مادة)، بلا بحث ✔، والحزم الجاهزة مخفية داخل الأقسام ✔. وبعض المواد في أماكن غير متوقعة: المسامير تحت «البناء»، والسخانات تحت «السباكة»، والمطابخ مع الأفران.

**الخلاصة:** الكود قوي ومليء بالميزات، لكنها مكدّسة على شاشات صُممت لشركة متمرسة. المورد العادي يحتاج تطبيقاً من نوع «فيه طلب؟ هذا سعري. أرسل.». الحل ليس إضافة ميزات، بل **وضع مبسّط افتراضي** و**إعدادات تُحفظ مرة واحدة** وتملأ كل عرض تلقائياً.

---

## 2. المشاكل المؤكدة، مدموجة ومرتبة حسب مراحل الرحلة

الخطورة: 🔴 حرجة · 🟠 عالية · 🟡 متوسطة · ⚪ منخفضة

### المرحلة 1: التسجيل والدخول والإعداد
| # | الخطورة | المشكلة | المكان | الحل |
|---|---|---|---|---|
| 1.1 | 🔴 | الدخول بالجوال للمشتري فقط. المورد يحتاج إيميلاً وكلمة مرور فيها حرف إنجليزي كبير وصغير ورقم، ثم رابط تفعيل قد يقع في «البريد غير الهام» | ✔ `register/page.tsx:474` (`selectedType==='contractor' && BUYER_PHONE_LOGIN`)، `lib/password.ts`، `register/page.tsx:80-84` | التسجيل للمورد بالجوال ورمز OTP (ثم واتساب عند تفعيله). الإيميل اختياري، ولا كلمة مرور |
| 1.2 | 🔴 | رقم جديد في صفحة الدخول ← «اكتب اسمك لإنشاء حساب مشتري». المورد يصبح مشترياً دون أن يعلم | ✔ `components/auth/PhoneOtpForm.tsx:25`، `login/page.tsx:309, 357` | بعد OTP لرقم جديد تظهر بطاقتان كبيرتان: «أبيع مواد» / «أشتري مواد» |
| 1.3 | 🟠 | السجل التجاري مطلوب عند التسجيل وبالرقم الموحد (7…) فقط. ومن ليس معه سجل يُدفع إلى «وسيط تسعير»، وهذا خطأ لموظف في محل أو لحِرفي | `register/page.tsx:265, 484-488`، `lib/cr.ts:71` | السجل يُطلب عند أول عرض أو أول ترسية. قبول رقم 1010 أو صورة الشهادة. عدم اقتراح «وسيط» لمجرد غياب السجل |
| 1.4 | 🟠 | الإعداد صفحة طويلة من 7–8 خطوات، ويعيد سؤال الاسم والسجل والنشاط. الدبوس إلزامي على الخريطة. فيه تحذير مخيف «لا يمكن تغييره لاحقاً إلا بطلب من الدعم» | `onboarding/page.tsx:42, 441-451` | معالج من 3 شاشات (§3). نقل الضريبة والتفاصيل إلى «حسّن ملفك» لاحقاً. حذف التحذير وجعل التغيير ذاتياً حتى أول صفقة |
| 1.5 | 🟠 | لا يوجد نوع «ورشة / حِرفي» ولا «متجر إلكتروني» | `lib/sellers.ts:78-92` | إضافة نشاطين: `workshop` و`online_store`. للمتجر الإلكتروني يصبح الدبوس اختيارياً |
| 1.6 | 🟡 | النصوص كلها عن «مواد البناء» («مؤسسة الصخر لمواد البناء»)، فالنجار أو صاحب الأثاث يشعر أن التطبيق ليس له | `register/page.tsx:63-66`، `onboarding/page.tsx:58` | نص محايد مع أمثلة للمهن |

### المرحلة 2: «ماذا تبيع؟»
| # | الخطورة | المشكلة | المكان | الحل |
|---|---|---|---|---|
| 2.1 | 🟠 | لا يوجد بحث في المنتقي | ✔ `SellWhatPicker.tsx` (لا حقل بحث) | مربع «اكتب ما تبيعه: مسامير، سخان، بلاط…» يعلّم القوائم المطابقة في كل الأقسام |
| 2.2 | 🟠 | الحزم الجاهزة («عدد وأدوات وخردوات» وغيرها) لا تظهر إلا داخل قسم مفتوح | ✔ `SellWhatPicker.tsx:42 packHome, :261`، `lib/supplierPacks.ts` | أول شاشة تكون «ما نوع محلك؟»: شبكة حزم بنقرة واحدة، والتفاصيل خلف «عدّل بالتفصيل» |
| 2.3 | 🟠 | أماكن غير متوقعة: المسامير تحت «البناء» مع أن تلميح قسم العدد يذكرها، والسخانات مع الخزانات، والمكيفات المنزلية مع التشيلرات، وخزائن المطبخ كلمة مفتاحية داخل «أجهزة المطبخ» | `lib/browseCategories.ts:18,32,55`، `types/index.ts:239` | وضع المثبّتات في القسمين. أقسام فرعية جديدة: «مكيفات منزلية»، «سخانات مياه»، «مطابخ تفصيل وتركيب» (يلزم تعديل جدول taxonomy **و**`SUB_CATEGORIES` معاً) |
| 2.4 | 🟡 | لا يوجد «أبيع كل هذا القسم»، والمحل العام يعلّم قائمة بعد قائمة. تعليمات صفحة التخصصات («أزل المواد») تناقض المنتقي («علِّم») | ✔ `SellWhatPicker.tsx:256-257, 312`، `specialties/page.tsx:349-350` | زر «أبيع كل ما في القسم» وحزمة «محل مواد بناء عام». استخدام فعل واحد في كل مكان |
| 2.5 | 🟡 | الصف له منطقتا نقر: المربع يحدّد والصف يفتح | `SellWhatPicker.tsx` | الصف كله نقرة واحدة تفتح القائمة، وزر «اختر الكل» في أعلاها |

### المرحلة 3: الصفحة الرئيسية للمورد
| # | الخطورة | المشكلة | المكان | الحل |
|---|---|---|---|---|
| 3.1 | 🟠 | قبل الوصول لأول طلب: hero و4 مربعات وقائمة تجهيز وحتى 6 تنبيهات (سجل، مراجعة، ضريبة، أسعاري، تنبيهات، صوت). والإحصاءات والنصائح في الأسفل | `supplier/dashboard/page.tsx:652-1045, 1325-1475` | وضع مبسّط افتراضي: بطاقة «الخطوة التالية» واحدة، ثم قائمة الطلبات مباشرة. الإحصاءات في تبويب «نشاطي» |
| 3.2 | 🟠 | «حسابك قيد المراجعة» لا يوضح إن كان يستطيع التسعير، فتنتظر نورة يوماً كاملاً | `dashboard/page.tsx:919-925` | «يمكنك التسعير الآن، والمراجعة تضيف شارة موثّق فقط» (إن صحّ ذلك) |
| 3.3 | 🟡 | بطاقة الطلب فيها حتى 6 شارات، ولا تبرز القيمة والمدينة والوقت المتبقي | `dashboard/page.tsx:1126-1200` | بطاقة من سطرين: «العنوان · القيمة» ثم «المدينة · المسافة · الوقت المتبقي · 4 مواد لك» |
| 3.4 | 🟡 | الفلاتر أربعة فقط، بلا قسم ولا مسافة ولا بحث. والحد 150 صفاً ✔ | `dashboard/page.tsx:1044-1049, 279` | شرائح الأقسام وفلتر المسافة وبحث، وتحميل الصفحات تدريجياً بدل حد 150 |
| 3.5 | 🟠 | إخفاء طلب يتطلب فتحه ثم النزول للأسفل، والسبب يُحفظ فقط ولا يغيّر شيئاً | `rfq/[id]/page.tsx:1113, 2964-2978` | زر «ما يناسبني» على البطاقة، بأسباب بنقرة واحدة يتحول كل منها إلى قاعدة («الكمية صغيرة» ← اقتراح حد أدنى) |
| 3.6 | 🟡 | نص الحالة الفارغة يعد بـ«طلبات في مدينتك» وهذا غير صحيح | `dashboard/page.tsx:1106`، `register/page.tsx:86` | تصحيح النص بعد إضافة نطاق التوصيل |

### المرحلة 4: استلام الطلب وتسعيره (أهم مرحلة)
| # | الخطورة | المشكلة | المكان | الحل |
|---|---|---|---|---|
| 4.1 | 🔴 | التوفّر ومدة التوصيل وطريقة التوصيل تبدأ فارغة في كل طلب، وزر الإرسال مقفل حتى يُجاب عنها | ✔ `rfq/[id]/page.tsx:103, 115, 694`، قائمة المنع `1262-1291` | «إعدادات عروضي الافتراضية» تُحفظ في قاعدة البيانات لكل الفريق وتملأ كل عرض، مع سطر ملخص «توصيل خلال يومين · متوفر · بدون تركيب — تغيير» |
| 4.2 | 🔴 | فحص توثيق الإيميل أو الجوال يحدث عند الضغط على «إرسال» بعد كتابة كل الأسعار | `rfq/[id]/page.tsx:1018-1023, 2057-2087` | التوثيق بالـOTP عند التسجيل. وإن بقي فحص، فيكون قبل فتح النموذج |
| 4.3 | 🔴 | محل بلا سجل لا يستطيع التسعير إطلاقاً، فالطلبات تنتهي وهو ينتظر صاحب المحل | `rfq/[id]/page.tsx:2039-2044`، `dashboard/page.tsx:833, 860` | 1–3 عروض بشارة «غير موثّق»، والسجل يُطلب قبل الترسية |
| 4.4 | 🟠 | الأخطاء تظهر واحداً واحداً بعد الضغط على إرسال | `rfq/[id]/page.tsx:813-861` | شريط ثابت في الأسفل «باقٍ: التوصيل، التوفّر»، كل عنصر ينقل إلى حقله |
| 4.5 | 🟠 | فقرات ضريبية طويلة مكررة في 3–4 أماكن، ومربع تحويل الأساس، وغير المسجّل يقرؤها رفضاً | `rfq/[id]/page.tsx:1329, 1363-1450` | الأساس الضريبي يُحفظ في الملف. سطر واحد «سعرك = ما يدفعه المشتري ✓» والتفاصيل خلف «ليش؟». ولغير المسجّل: «تستطيع المنافسة والفوز» |
| 4.6 | 🟠 | لا إدخال صوتي في صفحة المورد. الصوت موجود عند المشتري فقط (`contractor/rfq/quick`) | `rfq/[id]/page.tsx` | ميكروفون على حقول السعر والرد والملاحظات، بإعادة استخدام كود المشتري |
| 4.7 | 🟠 | التركيب: لا يُعرض إلا إذا طلبه المشتري، ومبلغه للكمية كلها، و«اكتب 0 إن كان مشمولاً». ولا يوجد خيار «لا أركّب أبداً» على مستوى الملف | `rfq/[id]/page.tsx:2389-2417` | سعر التركيب للوحدة مع حساب الإجمالي تلقائياً، وخيارات «مشمول / إضافي / لا أركّب». التركيب كإضافة اختيارية للمشتري. إعداد «لا أقدّم التركيب» في الملف |
| 4.8 | 🟠 | المصدر يُسأل ثلاث مرات للوسيط، وحقل إلزامي داخل قسم مطوي، ومحل مصدر واحد فقط لكل عرض | `rfq/[id]/page.tsx:1379-1398, 2743-2760, 2460-2466, 2830` | للشركة: إخفاء المصدر (من مخزوني). للوسيط: سؤال واحد «من أي محل؟» من محلاته المحفوظة، ومحل لكل بند. **لا حقل إلزامي داخل قسم مطوي** |
| 4.9 | 🟡 | الوحدة المختلفة تجعله يحسب الإجمالي بنفسه | `rfq/[id]/page.tsx:2428-2457` | سؤال واحد «كم قطعة في الكرتون؟» ثم حساب تلقائي |
| 4.10 | 🟡 | خيارات مدة التوصيل تتوقف عند «خلال أسبوع»، والمسمى «توصيل» بدل «تنفيذ» للتفصيل | `rfq/[id]/page.tsx:2694-2717` | للبنود المصنوعة حسب الطلب: «مدة التنفيذ» وخيارات أسبوعان / شهر / شهران |
| 4.11 | 🟡 | التعديل خلال 15 دقيقة فقط، وبعدها يُسحب العرض | `rfq/[id]/page.tsx:1239, 1811, 2920` | «خفّض السعر» متاح دائماً قبل الموعد النهائي، وتعديل دون سحب حتى يفتح المشتري العرض |
| 4.12 | 🟡 | الصفحة نحو 3000 سطر، وطويلة جداً على الجوال | `rfq/[id]/page.tsx` | وضع «سعر سريع» (§3) |
| 4.13 | 🟡 | لا يوجد عرض جزئي للكمية ولا بديل ولا أسعار جملة، وطلب من 40 بنداً يعني 40 بطاقة | `rfq/[id]/page.tsx:~2150-2400` | «الكمية المتاحة» و«أضف بديلاً» ووضع جدول للطلبات الطويلة (المرحلة 3) |
| 4.14 | 🟠 | للوسيط: أقساط آجل 30/60 معروضة بلا تحذير | `rfq/[id]/page.tsx:2839-2840`، `lib/paymentTerms.ts` | إخفاؤها أو التحذير منها، واختيار «عند الاستلام» أو «مقدّم» افتراضياً |

### المرحلة 5: بعد الترسية (الفاتورة والتسليم والدفع والرسائل)
| # | الخطورة | المشكلة | المكان | الحل |
|---|---|---|---|---|
| 5.1 | 🟠 | لا يستطيع تأكيد التسليم قبل رفع ملف الفاتورة، والرفع بلا كاميرا مباشرة | ✔ `DealProtection.tsx:260` (لا `capture`)، `:286` | زر «صوّر الفاتورة» (`capture=environment`) + «أنشئ الفاتورة لي» من بيانات العرض + السماح بالتسليم أولاً مع تذكير بالفاتورة |
| 5.2 | 🟠 | الرسائل نص فقط، بلا صورة ولا صوت | ✔ `messages/` (لا `type="file"` ولا `MediaRecorder`) | صور (بالكاميرا أولاً) ورسائل صوتية وردود جاهزة («متوفر»، «أقدر أوفر بديل») |
| 5.3 | 🔴 للشركات | عضو الفريق يسعّر فقط. الفاتورة والتسليم والدفع والمحادثات لصاحب الحساب وحده | `supplier/team/page.tsx:233`، `DealProtection.tsx:246-249, 284` | صلاحيات: مبيعات / محاسب / مشرف، وإسناد الصفقة لمن أرسل العرض |
| 5.4 | 🟠 | التسليم دفعة واحدة فقط، فلا دفعات ولا شحنات متعددة | `DealProtection.tsx:286, 293` | «سجّل دفعة تسليم» لكل شاحنة (المرحلة 3) |
| 5.5 | 🟠 | للورش: لا عربون ولا مراحل تصنيع وتركيب | `lib/paymentTerms.ts:5-9` | شرط «عربون % + الباقي بعد التركيب»، ومراحل «معاينة ← تصنيع ← تركيب» |
| 5.6 | 🟡 | نوافذ «لا يمكن التراجع» مخيفة، والدفع متروك للمحادثة | `DealProtection.tsx:371-401` | صياغة ألطف، وIBAN محفوظ يظهر للمشتري بعد الترسية |
| 5.7 | 🟡 | قائمة الصفقات تقول «إجراء مطلوب» دون أن تحدد الإجراء | `supplier/deals` | زر الإجراء التالي على كل بطاقة («ارفع الفاتورة»، «أكّد التسليم») |

### المرحلة 6: القائمة والإعدادات والتنبيهات
| # | الخطورة | المشكلة | المكان | الحل |
|---|---|---|---|---|
| 6.1 | 🔴 | الحد الأدنى للطلب يُعرض ويُحفظ في الإعدادات لكن الواجهة ترسل 0 والتوجيه يتجاهله | ✔ `settings/page.tsx:433, 1078-1083`، ✔ `supplier/dashboard/page.tsx:278 p_min_value: 0 // removed (owner 2026-11-21)`، ✔ `SellWhatPicker.tsx:94`، ✔ `navBadges.ts:61`، ✔ لا يوجد `min_order` في `247_routing_rotation.sql` | **قرار مالك:** إما إعادته كفلتر حقيقي (§4)، وإما حذف الخانة فوراً. خانة لا تعمل تهدم الثقة |
| 6.2 | 🔴 | لا يوجد إيقاف مؤقت للطلبات | ✔ grep: لا `paused/vacation/accepting_requests` في src أو migrations (التطابقات الموجودة لا علاقة لها) | مفتاح «أستقبل الطلبات / متوقف حتى…» (§4) |
| 6.3 | 🔴 | لا نطاق توصيل يحدده المورد، والمنطقة يقيدها المشتري فقط | ✔ `247_routing_rotation.sql:24-44` (`target_regions` / `nearby_only` من الطلب) | «أين توصّل؟» بنصف قطر أو مدن أو مناطق (§4) |
| 6.4 | 🟠 | التنبيهات خياران فقط (إيميل / واتساب)، وإشعار لكل طلب، بلا ملخص وبلا كتم لقسم | `settings/page.tsx:1115-1170`، `206_whatsapp_after_unread.sql` | ملخص كل ساعتين أو يومي، وكتم قسم، وعنوان إشعار غني «الرياض · بلاط 450م² · ينتهي بعد يومين» |
| 6.5 | 🟡 | أسماء متضاربة: «تخصصاتي» في القائمة، و«ماذا تبيع؟» في الصفحة، و«يناسب تخصصك» في الإشعار | ✔ `nav.ts:43`، `notifText.ts:117` | اسم واحد في كل مكان: **«ما أبيعه»** (وللوسيط «ما أسعّره») |
| 6.6 | 🟡 | محل بشخص واحد يرى «فروع الشركة» و«فريق العمل» | ✔ `nav.ts:47-48 only:'company'`، والمحل من نوع company | إخفاؤهما عن `retail_shop` حتى يطلب |
| 6.7 | 🟠 | «أسعاري» إدخال صنفاً صنفاً، بلا رفع Excel أو صورة، والأسعار المتذكّرة محفوظة في localStorage لكل جهاز | `supplier/prices/page.tsx`، مفتاح `tsk_myprices2_` | جدول أسعار يُولَّد مما يبيعه، واستيراد Excel أو صورة، وتعديل جماعي بالنسبة، والحفظ في قاعدة البيانات تحت `acting_uid` |
| 6.8 | 🟡 | لا معاينة لـ«كيف يراك المشتري» | `app/suppliers/[id]` (الدليل مطفأ) | بطاقة معاينة مع قائمة ثقة |

### تناقض يحتاج قرار المالك (الوسيط)
- `JoinLanding.tsx:64` يقول «مصادرك محفوظة»، بينما `SourceShop.tsx:18-20` يقول «وبعده يرى اسم المحل»، وتعليق الكود في `SourceShop.tsx:124-125` يقول إن الاسم لا يُعاد للمشتري أبداً. ذاكرة المشروع (قواعد الوسيط، migration 213) تقول إن المحل المصدر لا يُعرض للمشتري. **يجب توحيد قاعدة واحدة وعرضها في كل مكان.**
- لا يوجد شرح لـ«كيف يربح الوسيط». المطلوب بطاقة بمثال (سعر المحل 1000 ← عرضك 1080: من يدفع لمن ومتى)، أو إدخال منفصل لـ«سعر المحل» و«عمولتي».

---

## 3. إعادة التصميم الجذرية: رحلة المورد المثالية

### المبادئ
1. **سؤال واحد في كل شاشة.** لا توجد صفحة طويلة.
2. **أجب مرة واحدة ونتذكر للأبد.** كل جواب يتكرر يصبح إعداداً افتراضياً.
3. **وضع مبسّط افتراضياً، ووضع متقدم بزر.** المحل الصغير والوسيط والورشة يبدؤون مبسّطاً، والشركة الموثقة تبدأ متقدماً، ومفتاح التبديل في «حسابي».
4. **كلمات الناس بدل المصطلحات:** «ما أبيعه» لا «تخصصاتي»، «صوّر الفاتورة» لا «ارفع»، «وين بتوصّل؟» لا «مناطق التغطية»، «ملخص الصفقة» لا «البيان».
5. **صوت وكاميرا أولاً.** ميكروفون بجانب كل حقل نص أو سعر، وكاميرا بجانب كل رفع.
6. **لا حاجز قبل القيمة.** يرى الطلبات ويسعّر أولاً، والسجل والضريبة والإيميل تأتي لاحقاً عند الحاجة الفعلية.

### الشاشات

**A. الدخول (شاشة واحدة)**
«رقم جوالك» ← رمز (SMS الآن، واتساب لاحقاً). رقم جديد ← بطاقتان كبيرتان: **«أبيع / أصنع / أركّب»** و**«أشتري»**. رقم قديم ← يدخل مباشرة إلى لوحته. لا إيميل ولا كلمة مرور.

**B. الإعداد (3 شاشات، أقل من دقيقة)**
1. **«شو وضعك؟»**: «عندي محل» · «أشتغل في محل» (يربط بالمالك عبر دعوة أو يُنشئ حساب محل سجله لاحقاً) · «ورشة أو حِرفي» · «متجر أونلاين أو مستودع» · «ما عندي محل، أجيب أسعار من السوق». يمكن تغيير الاختيار حتى أول صفقة.
2. **«وين محلك ولحد وين بتوصّل؟»**: زر «استخدم موقعي» (المدينة والحي والدبوس بنقرة)، ثم شرائح «5 كم / 20 كم / مدينتي / منطقتي / كل المملكة». للمتجر الإلكتروني: «من أي مدينة تشحن؟» بلا دبوس إلزامي.
3. **«شو بتبيع؟»**: شبكة صور «نوع المحل»: عدد وخردوات، كهرباء، سباكة، سباكة+كهرباء، دهانات، بلاط وأدوات صحية، مكيفات وسخانات، مواد بناء عامة، ورشة نجارة، ألمنيوم وحدادة… نقرة واحدة، ثم سطر حي «ستصلك طلبات لـ 340 مادة · نحو 12 طلباً في الأسبوع بمنطقتك». تحتها: بحث «اكتب ما تبيعه»، و«صوّر رفوف محلك» (لاحقاً)، و«عدّل بالتفصيل».

بعدها مباشرة: «فعّل تنبيهات الطلبات» (push، وواتساب عند تفعيله) ← الصفحة الرئيسية. **السجل والضريبة والإيميل والدبوس الدقيق والصور تنتقل كلها إلى بطاقة «قوِّ ملفك» لاحقاً.**

**C. الرئيسية في الوضع المبسّط: صندوق طلبات واحد**
- أعلى الصفحة: مفتاح كبير **«أستقبل طلبات ✓ / متوقف حتى…»**.
- بطاقة «الخطوة التالية» واحدة فقط عند الحاجة (مثلاً «صفقة تنتظر تأكيد التسليم»).
- **«طلبات تنتظر سعرك»**: بطاقات كبيرة، كل بطاقة فيها صورة المادة، و«مسامير 3 إنش × 20 كرتون (+3 مواد)»، و«حي النرجس · 4 كم · باقي 5 ساعات»، وزر ذهبي واحد **«سعّر»**، وزر صغير **«ما عندي»** بأسباب بنقرة واحدة تتحول إلى قواعد.
- «صفقات تحتاجك»: الإجراء مكتوب على الزر.
- كل الباقي (المبيعات، نسبة الفوز، النصائح) في تبويب «نشاطي».

**D. التسعير السريع (الوضع الافتراضي)**
- رأس الصفحة: ملخص الطلب ومدينته والوقت المتبقي.
- لكل بند صف واحد: صورة، اسم، كمية × وحدة، **حقل سعر الوحدة مع 🎤** (يقول «ثمانية عشر ريال» فيُملأ الحقل)، و«عبّأنا من أسعارك ✓» إن وُجد سعر محفوظ. التركيب إن وُجد: شريحة «مشمول / +__ للوحدة / لا أركّب» تأتي افتراضياً من الملف.
- سطر ملخص واحد: **«توصيل مجاني خلال يومين · متوفر الآن · السعر شامل الضريبة · صالح 3 أيام — تغيير»**.
- زر ثابت في الأسفل: **«أرسل العرض — 3,450 ر.س»**. إن نقص شيء: «باقٍ: سعر بند واحد» ← نقرة تنقل إليه.
- «تفاصيل إضافية» (مطوية): العلامة، الضمان، الملاحظات، شروط الدفع، المرفقات، البديل، الكمية الجزئية.
- بعد الإرسال: «ترتيبك الآن 2 من 4» حتى تبدأ فترة الحجب، و«خفّض السعر» متاح حتى الموعد النهائي.

**E. بعد الترسية**
خط زمني بلغة المهنة: للبضاعة «جهّز ← سلّم ← استلم المشتري ← استلمت المبلغ»، وللتركيب «موعد التركيب ← تم التركيب»، وللتفصيل «معاينة ← تصنيع ← تركيب». الفاتورة: «صوّر الفاتورة 📷» أو «أنشئها لي» بنقرة. الدفع: طريقة الدفع وIBAN محفوظ يظهر للمشتري تلقائياً.

**F. الرسائل**
صورة بالكاميرا، ورسالة صوتية، وردود جاهزة فوق لوحة المفاتيح.

**G. القائمة (5 عناصر فقط)**
الطلبات · صفقاتي · الرسائل · **ما أبيعه وأسعاري** · حسابي (داخله: إعدادات البيع، الفريق والفروع للشركات فقط، الدعوة، الاقتراحات، التبديل إلى الوضع المتقدم).

**H. أسعاري**
جدول يُولَّد تلقائياً من المواد التي علّمها، مرتب بالأكثر طلباً منه، بحقل رقم واحد لكل صف. زر «ارفع Excel / صوّر قائمة الأسعار» (قراءة بالذكاء الاصطناعي ثم تأكيد)، و«ارفع قسم الحديد 3%»، و«أسعاري ما زالت صالحة هذا الأسبوع ✓». أسعار كل عرض تُحفظ تلقائياً (مفعّل افتراضياً) في قاعدة البيانات للفريق كله.

**I. واتساب (عند تفعيل Cloud API)**
القناة الأساسية للمورد: «طلب جديد: مكيف سبليت 2 طن + تركيب · حي النرجس · 4 كم · سعّر الآن ←» برابط مباشر لشاشة التسعير السريع. وملخص مجمّع للمحلات الكبيرة. وفي مرحلة لاحقة: الرد بالسعر من واتساب للطلبات ذات البند الواحد.

---

## 4. إعدادات بيع جديدة («إعدادات البيع») وربطها بالتوجيه

| الإعداد | الشكل في الواجهة | التخزين المقترح | أثره في التوجيه |
|---|---|---|---|
| استقبال الطلبات | مفتاح على الرئيسية + «حتى تاريخ» | `profiles.receiving_paused_until timestamptz` | استبعاد المورد في `notify_suppliers_for_rfq` و`get_supplier_feed` و`count_matching_suppliers` عندما `paused_until > now()`. التخصصات تبقى محفوظة |
| إيقاف قسم مؤقتاً | مفتاح في كل بطاقة قسم | `supplier_paused_subs (supplier_id, sub_key, until)` | استبعاد البند المطابق |
| نطاق التوصيل | شرائح نصف القطر، أو مدن، أو مناطق، أو كل المملكة | `profiles.service_mode ('radius'/'cities'/'regions'/'kingdom')`، `service_radius_km int`، `service_cities text[]`، `service_regions text[]`. ونصف قطر لكل فرع اختياري في `branches.radius_km` | فلتر صارم بـ`supplier_distance_km` (موجودة) أو المدن أو المناطق في التوجيه والفيد و`check_offer_region_eligibility`. عند الفيد الفارغ: «وسّع نطاقك؟» |
| نطاق التركيب | نصف قطر أصغر (اختياري) | `install_radius_km` | البنود ذات `with_install` تستخدم هذا النطاق |
| الحد الأدنى للطلب | شرائح «بلا / 500 / 1,000 / 5,000 / 20,000» | `min_order_value` (موجود) | **قاعدة ناعمة:** تُطبق على القيمة التقديرية لبنوده فقط. الطلبات بلا تقدير لا تُستبعد. ما تحت الحد يذهب لتبويب «طلبات صغيرة» دون إشعار، بدل الإخفاء التام. (قرار المالك بتاريخ 2026-11-21 أزاله، ويلزم قرار جديد) |
| حد أدنى للكمية لكل قسم | للجملة، اختياري (مثلاً حديد ≥ 5 طن) | `supplier_sub_min_qty` | المرحلة 3 |
| نوع العملاء | مقاولون وشركات / أفراد لمنازلهم / الكل | `profiles.serve_buyer_types text[]` | فلتر بعلَم «لبيتي» في الطلب |
| حجم التنبيهات | فوراً / ملخص كل ساعتين / يومي 8 ص + ساعات هدوء + فقط فوق قيمة X أو داخل Y كم | `notif_frequency`، `quiet_from/to`، `notif_min_value` | الإشعار داخل التطبيق يُنشأ دائماً، أما push وواتساب فيمرّان عبر وظيفة تجميع (cron) |
| إعدادات العرض الافتراضية | التوفّر، طريقة التوصيل ورسومه، أيام التوصيل (لكل قسم)، الصلاحية، أساس الضريبة، شروط الدفع، التركيب (لا أركّب / سعر افتراضي)، المصدر | `supplier_offer_defaults` (جدول بمفتاح `acting_uid`) | لا أثر في التوجيه. تملأ نموذج التسعير مسبقاً |
| الدفع | نقداً عند الاستلام / تحويل + IBAN | `supplier_payout` | يظهر للمشتري بعد الترسية فقط |
| المحلات المصدر (للوسيط) | قائمة محفوظة: اسم، مدينة، ضريبة | `agent_source_shops` | اختيار بنقرة لكل بند |

**أسباب «ما عندي» تتحول إلى قواعد:** «بعيد» ← «قلّص نطاقك إلى X كم؟». «كمية صغيرة» ← «حد أدنى X؟». «لا أبيعها» ← إضافة إلى `supplier_excluded_products` (موجود). «جدولي ممتلئ» ← «أوقف الطلبات حتى…؟».

**ضمان التغطية:** كل فلتر جديد يقلّل الموردين المطابقين. يجب أن يستخدم `count_matching_suppliers` و`get_rfq_coverage` القواعد نفسها حتى يبقى تنبيه «لا يوجد مورد» للمدير صحيحاً، ويجب تحديث `supabase/tests/routing_coverage.sql`. واقتراح: إن أصبح البند بلا أي مورد بسبب الإيقاف أو النطاق فقط، يُرسل كاحتياط للأقرب مع شارة «خارج نطاقك المعتاد».

---

## 5. Implementation plan (for engineers)

Conventions: strict TS, `L(en,ur,ar)` for every string, MSA Arabic, `acting_uid()` for supplier-side checks, `getRouteUser()` in routes, new migrations from **300** (299 is uncommitted in the working tree), drop old RPC overloads before changing signatures, and keep `supabase/tests/e2e_deal_flow.sql` and `routing_coverage.sql` green. **Every user-facing change must be mirrored in `C:\dev\taseerak-mobile`** (shared `src/types`, `src/lib/*`). Message the mobile session after each shipped change.

### Phase 1: Quick wins (2–4 days, no schema risk)
| Agent | Files owned | Work |
|---|---|---|
| P1-A Copy & nav | `src/lib/nav.ts`, `src/lib/notifText.ts`, `src/app/(dashboard)/supplier/specialties/page.tsx` (strings only), `dashboard/page.tsx` copy lines 907-910/1106/1146, `rfq/[id]` copy 1512 | Rename «تخصصاتي» to «ما أبيعه» (agents: «ما أسعّره») everywhere. Hide branches/team for `provider_type='retail_shop'`. Fix the empty-state "in your city" copy. Review card: "you can price now". Rename «بيان الصفقة» to «ملخص الصفقة». Remove the stale sector-era strings. Richer `new_rfq` text (city · item count · deadline) |
| P1-B Min-order decision | `settings/page.tsx:1078-1083` | Until the owner decides: hide the dead field (or label it "coming soon"). Never ship a saved-but-ignored setting |
| P1-C Picker | `src/components/shared/SellWhatPicker.tsx`, `src/lib/supplierPacks.ts`, `src/lib/browseCategories.ts` | Top-level shop-type pack grid as step 0. Search box (normalizeText over product names → tick list/product). «أبيع كل القسم» toggle. Whole-row tap target. Fasteners visible in tools and building. One consistent verb |
| P1-D Pricing defaults (client-only v0) | `src/app/(dashboard)/supplier/dashboard/rfq/[id]/page.tsx` | Prefill availability, delivMode, deliveryDays, validity and vatIncluded from the seller's last sent offer (read the last `offers` row by `acting_uid`, not localStorage). Summary line plus «تغيير». Sticky "what's left" bar that scrolls to the field. Move the required source chooser out of the collapsed section (hide it for companies, default `own_stock`). Collapse the VAT notices to one line plus a «لماذا؟» sheet. Non-VAT reassurance copy |
| P1-E Deal & camera | `src/components/shared/DealProtection.tsx`, `supplier/deals/page.tsx` | `accept="image/*,application/pdf"` plus a camera-first «صوّر الفاتورة» button (`capture="environment"`). Softer confirm copy. Next-action label and button on the deals list cards |
| P1-F Home simplification | `src/app/(dashboard)/supplier/dashboard/page.tsx` | Single prioritised "next step" card (merge the checklist and banners). Request list moves directly under the hero. Stats and tips go to a collapsible «نشاطي». Compact 2-line card. «ما عندي» chip on the card that reuses the existing dismiss RPC with one-tap reasons |

### Phase 2: Core restructure (1–2 weeks)
| Agent | Files owned | Work |
|---|---|---|
| P2-A Seller phone auth | `src/app/(auth)/login/page.tsx`, `register/page.tsx`, `src/components/auth/PhoneOtpForm.tsx`, `src/lib/features.ts`, auth route(s) | Role-neutral phone OTP. New-number role choice («أبيع» / «أشتري»). Seller profile created with `role='supplier'`. Email optional. A verified phone counts as contact-verified, which removes the email gate at `rfq/[id]:1018-1023, 2057-2087`. WhatsApp OTP when the WABA token is live. Mirror in mobile R-auth. (No CAPTCHA change before mobile R7.) |
| P2-B Onboarding wizard | `src/app/(dashboard)/onboarding/page.tsx`, `src/lib/sellers.ts` | 3 screens (situation → location+range → shop-type pack). New activities `workshop` and `online_store` (check the `zz_derive_supplier_tier` trigger handles them; migration needed). "I work in a shop" path leads to an owner invite or a pending-CR shop. Kind is self-changeable until the first deal. Remove the "cannot change" warning. CR/VAT/map move to a «قوِّ ملفك» card |
| P2-C DB: seller settings (migration 300+) | `supabase/migrations/300_seller_settings.sql`, `301_routing_seller_rules.sql`, `supabase/tests/routing_coverage.sql`, `e2e_deal_flow.sql` | Columns/tables in §4: `receiving_paused_until`, `service_mode/radius/cities/regions`, `install_radius_km`, `serve_buyer_types`, `notif_frequency/quiet hours/min`, `supplier_offer_defaults`, `supplier_paused_subs`. Update `notify_suppliers_for_rfq` (latest = 247), `get_supplier_feed` (245), `count_matching_suppliers` (153→latest), `get_rfq_coverage`, and `check_offer_region_eligibility` with identical predicates (factor out one `supplier_matches_rfq_item(p, r, it)` SQL function so all four share the rules). Soft min-order: excluded from notify, but shown in the feed under a `small` flag. Fallback-to-nearest when coverage = 0. Add E2E checks: paused supplier not notified; out-of-radius not notified; coverage alert still fires |
| P2-D Settings UI | `src/app/(dashboard)/settings/page.tsx` (sell section), new `src/components/supplier/SellSettingsSheet.tsx`, home hero toggle in `dashboard/page.tsx` (coordinate with P1-F owner) | «إعدادات البيع» sheet: pause, range, min order, buyer types, notifications volume, offer defaults, payment/IBAN. Dismiss-reason → rule prompts |
| P2-E Pricing quick mode | `rfq/[id]/page.tsx` (sole owner in this phase), new `src/components/supplier/QuickPriceForm.tsx` | Use `supplier_offer_defaults`. Per-unit install price with auto total. Optional install add-on. Profile "no install". Unit-conversion helper. Execution-time chips for made-to-order. Mic on price/notes (extract the speech hook from `contractor/rfq/quick` into `src/lib/voice.ts`). Voluntary «خفّض السعر» until the deadline. Live rank after send |
| P2-F Prices table | `src/app/(dashboard)/supplier/prices/page.tsx`, migration for server-side remembered prices | Table generated from ticked products. Inline save. % bulk change. Move `tsk_myprices2_` to the DB under `acting_uid`. Auto-save offer prices (default on). Excel/CSV import with a template. Photo price-list parse needs **owner $ approval** if it uses a paid API |
| P2-G Messages media | `src/app/(dashboard)/messages/*`, storage bucket + RLS, `send_message` RPC (attachments jsonb) | Photo (camera-first), voice notes (MediaRecorder → storage), quick replies |
| P2-H Agent clarity | `src/components/rfq/SourceShop.tsx`, `JoinLanding.tsx`, `onboarding` agent block | **Owner decides** the single source-visibility rule. "How you earn" card with a worked example. Saved source shops. Hide or warn on net30/60 terms for agents. «ضمن حدّك» tag on cards |

### Phase 3: Depth (3–6 weeks)
- **Team roles** (sales / accountant / supervisor), deal assignment to the offering member, request assignment by branch/section, a live "being priced by" lock (`company_members.role`, `deal_assignee`, RLS via `acting_uid()` plus a role check). Files: `supplier/team`, `DealProtection.tsx`, migrations.
- **Batched deliveries and partial invoices**, and made-to-order stages (visit → production → install) with a **deposit %** payment term (`lib/paymentTerms.ts`, deal tables, `DealProtection.tsx`).
- **Auto-generated simple/simplified invoice** from the offer (reuse the ZATCA builder from `contractor/orders/[id]`).
- **Partial-quantity, alternative-line and wholesale-tier quotes**, and a table mode for long BOQs.
- **WhatsApp as the primary seller channel** (deep link to quick pricing, digests, later reply-to-price). Blocked on the Cloud API token and templates.
- **"How buyers see you"** preview plus trust checklist, a portfolio gallery for workshops, and a monthly performance summary.
- Taxonomy split: «مكيفات منزلية» vs «تكييف مركزي», «سخانات مياه», «مطابخ تفصيل وتركيب». This must be done in **both** the `taxonomy` table and `SUB_CATEGORIES`, followed by the orphan-grouping audit and a supplier backfill migration.

### Mobile app must mirror
Seller phone OTP plus role choice; the 3-screen onboarding; the pack-first picker with search and section toggle; the simple home (pause toggle, single next-step card, compact cards, «ما عندي»); the quick-price form with defaults, sticky missing-bar, mic and unit helper; the sell-settings sheet; the camera invoice and deal next-action buttons; chat photo/voice/quick replies; the prices table; and every renamed label («ما أبيعه»). The DB changes (P2-C) are shared, so the mobile app only needs UI. Log owner-requested items in `docs/PLAY_TESTING_CHANGELOG.md`.

### Owner decisions needed before Phase 2
1. Bring back the minimum order (soft rule plus a «طلبات صغيرة» tab) or delete it.
2. Can a shop send 1–3 offers before its CR is verified?
3. One rule for whether the buyer ever sees the agent's source shop.
4. Seller-declared delivery range as a hard filter, with a fallback when nobody covers an item?
5. Approve the cost of photo price-list / CR OCR, if a paid API is used.
