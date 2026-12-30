import { Bot, FileSearch, ShieldCheck } from 'lucide-react';
import { Logo } from '../components/Layout';

const POINTS = [
  { icon: FileSearch, title: 'Receipts read by AI', text: 'Snap a photo: merchant, totals, tax and line items are extracted and cross-checked.' },
  { icon: ShieldCheck, title: 'Audited against your policy', text: 'Every claim is checked against your own expense policy, with the exact clause cited.' },
  { icon: Bot, title: 'Managers decide faster', text: 'Risk-ranked review queue, duplicate detection and optional auto-approval.' },
];

export default function AuthLayout({ children }) {
  return (
    <div className="grid min-h-full lg:grid-cols-2">
      <div className="flex flex-col justify-center px-6 py-12 sm:px-12">
        <div className="mx-auto w-full max-w-sm">
          <Logo className="mb-10" />
          {children}
        </div>
      </div>
      <div className="hidden flex-col justify-center bg-brand-900 px-16 text-white lg:flex">
        <h2 className="text-3xl font-semibold leading-tight">Expense claims, audited in seconds.</h2>
        <p className="mt-3 max-w-md text-brand-100">
          A MERN platform with two Python AI microservices: Claude vision for receipts and retrieval-augmented policy audits.
        </p>
        <ul className="mt-10 space-y-6">
          {POINTS.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex gap-4">
              <div className="rounded-lg bg-white/10 p-2">
                <Icon className="h-5 w-5" aria-hidden />
              </div>
              <div>
                <p className="font-medium">{title}</p>
                <p className="text-sm text-brand-100">{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
