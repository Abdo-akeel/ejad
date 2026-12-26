export type Result = { ok: true; message?: string; link?: string } | { ok: false; error: string };
/** photo إيصال الصورة المرفوعة، يُرسل مع حفظ العقار */
export type Upload = { ok: true; photo: string } | { ok: false; error: string };
