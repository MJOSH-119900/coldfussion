'use client';

export default function CustomOrderAgreementSample() {
  return <main className="min-h-screen bg-slate-100 px-4 py-8 text-slate-900 sm:px-8">
    <style jsx global>{`@page{size:A4;margin:16mm}@media print{body{background:#fff!important}.no-print{display:none!important}.paper{box-shadow:none!important;border:0!important;margin:0!important;max-width:none!important;padding:0!important}.line{border-bottom:1px solid #64748b;min-height:1.8rem}}`}</style>
    <div className="no-print mx-auto mb-4 flex max-w-3xl flex-wrap items-center justify-between gap-3"><a href="/faq#custom-order-guidelines" className="text-sm font-bold text-violet-800 underline">← Back to Help &amp; Safety</a><button onClick={() => window.print()} className="rounded-xl bg-violet-800 px-5 py-3 text-sm font-bold text-white">Print / Save as PDF</button></div>
    <article className="paper mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white p-7 shadow-lg sm:p-10">
      <p className="text-xs font-black uppercase tracking-[.18em] text-violet-700">Centrafuse · Sample for buyer and maker</p>
      <h1 className="mt-2 text-2xl font-black sm:text-3xl">Custom Order Agreement</h1>
      <p className="mt-2 text-sm leading-6 text-slate-600">Complete this together before the maker starts work or the buyer pays a deposit. Write “not applicable” where needed. Attach or identify reference pictures and keep the same completed copy.</p>
      <div className="mt-7 grid gap-x-8 gap-y-5 sm:grid-cols-2">
        <Field label="Agreement date"/><Field label="Order / reference number"/><Field label="Maker’s full name and business"/><Field label="Maker’s WhatsApp / contact"/><Field label="Buyer’s full name"/><Field label="Buyer’s WhatsApp / contact"/>
      </div>
      <h2 className="mt-8 border-b border-slate-300 pb-2 font-black">1. Item and agreed specifications</h2>
      <div className="mt-4 space-y-4"><Field label="Item, design or service"/><Field label="Reference photo / sketch (attach or describe)"/><Field label="Materials, colour, finish, style and other details"/><Field label="Measurements / size / quantity"/></div>
      <h2 className="mt-8 border-b border-slate-300 pb-2 font-black">2. Price and payment</h2>
      <div className="mt-4 grid gap-x-8 gap-y-4 sm:grid-cols-2"><Field label="Total agreed price (₦)"/><Field label="Deposit (₦) and due date"/><Field label="Balance (₦) and due date"/><Field label="Payment method and payment evidence"/></div>
      <h2 className="mt-8 border-b border-slate-300 pb-2 font-black">3. Timing, delivery and checks</h2>
      <div className="mt-4 space-y-4"><Field label="Expected ready date; how delays will be communicated"/><Field label="Delivery / pickup method, address or area, fee and responsible party"/><Field label="How the buyer will inspect or confirm receipt"/><Field label="What happens if the result differs from the agreed specifications (including correction, alteration, cancellation or refund terms)"/></div>
      <h2 className="mt-8 border-b border-slate-300 pb-2 font-black">4. Changes and concerns</h2>
      <div className="mt-4 space-y-4"><Field label="How either party can request a change and confirm any price / date change"/><Field label="How the parties will first try to resolve a concern"/></div>
      <p className="mt-7 rounded-xl bg-amber-50 p-4 text-sm leading-6 text-amber-950"><strong>Platform note:</strong> The buyer and maker negotiate and agree directly. Centrafuse only provides the marketplace and may retain a copy uploaded by the maker for administrative records. Centrafuse does not sign for either party, hold custom-order payments, guarantee performance, or promise to refund. Consumer rights and applicable complaint processes still apply.</p>
      <h2 className="mt-8 font-black">5. Confirmation by both parties</h2>
      <p className="mt-2 text-sm leading-6 text-slate-600">Each person confirms they reviewed the completed details and has a copy. For remote orders, use one of the confirmation methods below and keep the evidence with this form.</p>
      <div className="mt-5 grid gap-8 sm:grid-cols-2"><Signature label="Maker signature / typed full name"/><Signature label="Buyer signature / typed full name"/><Field label="Maker confirmation date"/><Field label="Buyer confirmation date"/></div>
      <h2 className="mt-8 font-black">Remote confirmation options</h2>
      <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm leading-6 text-slate-700"><li>Both parties fill and sign this document electronically, or print, sign, and exchange clear photos / scans.</li><li>If signing the file is not practical, one party sends the completed terms in WhatsApp or email. The other replies with their full name, date, and “I agree to these custom order terms.” Both keep the full conversation and each party’s copy.</li><li>The maker uploads the completed signed copy or a clear copy of the written confirmation to the vendor dashboard under <strong>Custom agreements</strong> for the admin record. The buyer should keep their own copy too.</li></ol>
      <p className="mt-8 border-t border-slate-200 pt-4 text-xs leading-5 text-slate-500">This is a practical discussion template, not legal advice or a substitute for any protections under Nigerian consumer law. Adapt it to the order; do not leave important terms unclear.</p>
    </article>
  </main>;
}

function Field({ label }: { label: string }) { return <label className="block text-sm font-semibold text-slate-700">{label}<span className="line mt-2 block border-b border-dashed border-slate-400"/></label>; }
function Signature({ label }: { label: string }) { return <label className="block text-sm font-semibold text-slate-700">{label}<span className="line mt-8 block border-b border-slate-500"/></label>; }
