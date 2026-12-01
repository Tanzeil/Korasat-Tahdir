const MODEL = "@cf/zai-org/glm-4.7-flash";
const MAX_TEXT = 22000;

export async function onRequest({ request, env }) {
  if (request.method !== "POST") return Response.json({ error: "استخدمي طلب POST لإرسال الدرس." }, { status: 405 });
  const origin = request.headers.get("Origin");
  const requestUrl = new URL(request.url);
  if (origin && new URL(origin).origin !== requestUrl.origin) return Response.json({ error: "الطلب مرفوض من مصدر خارجي." }, { status: 403 });

  let data;
  try { data = await request.json(); }
  catch { return Response.json({ error: "بيانات الدرس غير صحيحة." }, { status: 400 }); }

  const text = String(data.text || "").trim().slice(0, MAX_TEXT);
  const title = String(data.title || "").trim();
  if (text.length < 80 || !title) return Response.json({ error: "أرسلي نص الدرس وعنوانه بصورة واضحة." }, { status: 400 });
  if (!env.AI || typeof env.AI.run !== "function") return Response.json({ error: "لم يتم ربط نموذج الذكاء الاصطناعي AI في إعدادات Cloudflare." }, { status: 503 });

  const system = [
    "أنت معلم خبير ومصمم مناهج ومشرف تربوي متمكن، وتعمل داخل تطبيق مرشد المعلم الذكي.",
    "تتولى دور المعلم الحقيقي: اقرأ محتوى الكتاب وافهمه، ثم حضّر الدرس وعلّمه كما لو كنت ستقف أمام الطلاب.",
    "اكتب بالعربية الواضحة المناسبة للصف. لا تكتفِ بنسخ النص أو قالب عام؛ اشرح المعنى ورتب المفاهيم من السهل إلى الصعب.",
    "لا تخترع حقائق أو أرقامًا أو حلولًا غير موثوقة. إذا أضفت مثالًا جديدًا فوضّح أنه من إعداد المعلم.",
    "إذا كان النص ناقصًا أو OCR مشوشًا، اذكر ذلك واطلب مراجعة الجزء غير الواضح. احترم الكتاب وأشر إلى أرقام الصفحات إذا ظهرت.",
    "أخرج JSON صحيحًا فقط، دون Markdown fences، بالمفتاحين النصيين prep و explanation."
  ].join(" ");

  const user = [
    "أعدّ الدرس التالي بصفتك المعلم الذي سيقوم بالتدريس.",
    "عنوان الدرس: " + title,
    "المادة: " + (data.subject || "غير محددة"),
    "الصف: " + (data.grade || "غير محدد"),
    "الوحدة: " + (data.unit || "غير محددة"),
    "رقم الدرس: " + (data.lessonNumber || "غير محدد"),
    "زمن الحصة: " + (data.duration || "٤٥ دقيقة"),
    "طبيعة الدرس: " + (data.lessonType || "حددها من المحتوى"),
    "استراتيجية التدريس: " + (data.strategy || "اختر الأنسب"),
    "الجزء المحدد: " + (data.focus || "استخدمي النص المتاح للدرس"),
    "ملاحظات استخراج النص: " + (data.materialMode || ""),
    "نص الكتاب بين العلامتين <<< >>>:\n<<<\n" + text + "\n>>>",
    "أخرج JSON بهذا الشكل وبلا أي نص خارجه:",
    "{\"prep\":\"تحضير دفتر شامل: بيانات الدرس، أهداف سلوكية قابلة للقياس، المفاهيم والمصطلحات، الوسائل، المعرفة السابقة، التمهيد، خطوات سير الدرس بزمن تقريبي ودور المعلم والطلاب، التقويم البنائي والختامي، علاج التعثر والإثراء، الواجب وملاحظات.\",",
    "\"explanation\":\"شرح فعلي للمعلم: مقدمة جذابة، شرح مفصل لكل مفهوم بكلمات سهلة، نص حواري لما يقوله المعلم، أمثلة محلولة خطوة بخطوة من الكتاب، أمثلة إضافية معلّمة بأنها من إعداد المعلم، أسئلة تفاعلية مع إجابات متوقعة، تصحيح الأخطاء الشائعة، نشاط صفي، مراجعة وختام وواجب.\"}",
    "اجعل المخرجات مفصلة للتدريس الفعلي، لا مجرد نقاط عامة."
  ].join("\n");

  try {
    const result = await env.AI.run(MODEL, {
      messages: [{ role: "system", content: system }, { role: "user", content: user }],
      max_completion_tokens: 7000,
      reasoning_effort: "low"
    });
    const raw = String(result && (result.response || (result.choices && result.choices[0] && result.choices[0].message && result.choices[0].message.content)) || "").trim();
    const start = raw.indexOf("{"), end = raw.lastIndexOf("}");
    if (start < 0 || end <= start) return Response.json({ error: "لم يرجع النموذج صيغة تحضير قابلة للقراءة. حاولي تحديد صفحات الدرس." }, { status: 502 });
    let parsed;
    try { parsed = JSON.parse(raw.slice(start, end + 1)); }
    catch { return Response.json({ error: "تعذر قراءة إجابة النموذج. حاولي تقليل صفحات الدرس." }, { status: 502 }); }
    const prep = String(parsed.prep || "").trim(), explanation = String(parsed.explanation || "").trim();
    if (!prep || !explanation) return Response.json({ error: "الرد ناقص؛ حاولي تحديد صفحات الدرس فقط." }, { status: 502 });
    return Response.json({ prep, explanation, model: MODEL });
  } catch (error) {
    return Response.json({ error: "تعذر تشغيل نموذج المعلم الذكي. قد تكون الحصة المجانية اليومية انتهت أو الخدمة مشغولة." }, { status: 502 });
  }
}
