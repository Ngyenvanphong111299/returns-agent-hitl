import { RequestForm } from "@/components/RequestForm";

export default function HomePage() {
  return (
    <div className="relative mx-auto w-full max-w-6xl px-5 pb-10">
      <section className="relative overflow-hidden rounded-[1.75rem] border border-[var(--line)] px-6 py-14 md:px-12 md:py-20">
        <div className="hero-wash" />
        <div className="relative grid items-center gap-10 md:grid-cols-[1.15fr_0.85fr]">
          <div className="fade-up">
            <p className="display text-5xl leading-[0.95] text-[var(--dew-deep)] md:text-7xl">
              Veyra Dewlight
            </p>
            <h1 className="mt-5 max-w-xl text-2xl font-semibold leading-snug text-[var(--ink)] md:text-3xl">
              Returns that stay on policy — with a human still in the loop.
            </h1>
            <p className="mt-4 max-w-lg text-[var(--ink-soft)]">
              A sandbox agent for the fictional skincare brand Veyra Dewlight. It
              reads the request, checks order + policy with typed tools, drafts a
              reply, and waits for staff approval before any store write.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a className="btn btn-primary" href="#request">
                Open return request
              </a>
              <a className="btn btn-ghost" href="/staff">
                View staff queue
              </a>
            </div>
          </div>
          <div
            className="drift relative hidden min-h-[280px] rounded-[1.5rem] border border-[var(--line)] md:block"
            style={{
              background:
                "radial-gradient(circle at 30% 20%, #ffffffcc, transparent 45%), linear-gradient(160deg, #9fc4bc 0%, #2f7a6d 45%, #1d5249 100%)",
            }}
            aria-hidden
          >
            <div className="absolute inset-6 rounded-[1.1rem] border border-white/25 bg-white/10 backdrop-blur-sm" />
            <div className="absolute bottom-8 left-8 right-8 text-white">
              <p className="display text-3xl">Morning Mist</p>
              <p className="mt-1 text-sm text-white/85">
                Policy window · final-sale guards · HITL queue
              </p>
            </div>
          </div>
        </div>
      </section>

      <section id="request" className="mt-10 scroll-mt-8">
        <RequestForm />
      </section>
    </div>
  );
}
