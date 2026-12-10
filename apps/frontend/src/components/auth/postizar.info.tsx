'use client';

import { FC, ReactNode, useCallback, useEffect, useRef, useState } from 'react';

type PanelId =
  | 'what'
  | 'how'
  | 'benefits'
  | 'resources'
  | 'terms'
  | 'privacy';

const EVENT = 'postizar:open';

export const openPostizarPanel = (id: PanelId) => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(EVENT, { detail: id }));
  }
};

const MENU: { id: PanelId; label: string; hint: string }[] = [
  { id: 'what', label: 'What is PostiZar', hint: 'The posting desk in one look' },
  { id: 'how', label: 'How it works', hint: 'Connect, fill, schedule' },
  { id: 'benefits', label: 'What you get', hint: 'Time back, one calendar' },
  { id: 'resources', label: 'Getting started & FAQ', hint: 'First steps, common questions' },
  { id: 'terms', label: 'PostiZar terms', hint: 'Plain-English terms' },
];

const TITLES: Record<PanelId, string> = {
  what: 'What is PostiZar',
  how: 'How it works',
  benefits: 'What you get',
  resources: 'Getting started & FAQ',
  terms: 'PostiZar terms of service',
  privacy: 'PostiZar privacy summary',
};

const Img: FC<{ src: string; alt: string; wide?: boolean }> = ({ src, alt, wide }) => (
  <img
    src={src}
    alt={alt}
    loading="lazy"
    decoding="async"
    width={wide ? 1200 : 800}
    height={wide ? 675 : 600}
    className="w-full h-auto rounded-[14px] border border-[#E2B84A]/30 bg-[#18214A]"
  />
);
const AiNote: FC = () => (
  <p className="text-[11px] text-[#A9A4C9] mt-[4px] mb-[6px]">Illustrations are AI-generated.</p>
);

const H: FC<{ children: ReactNode }> = ({ children }) => (
  <h3 className="text-[17px] font-[700] text-[#F3D27A] mt-[18px] mb-[6px]">{children}</h3>
);
const P: FC<{ children: ReactNode }> = ({ children }) => (
  <p className="text-[15px] leading-[1.6] text-[#DCD8F2] mb-[8px]">{children}</p>
);
const Note: FC = () => (
  <p className="text-[12px] text-[#A9A4C9] mt-[10px]">Results vary. Time saved depends on your content, channels and plan.</p>
);

const Step: FC<{ n: number; title: string; img: string; alt: string; children: ReactNode }> = ({ n, title, img, alt, children }) => (
  <div className="grid gap-[12px] md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] items-center rounded-[16px] bg-[#1A2352] border border-[#2E3A7A] p-[12px] mb-[12px]">
    <Img src={img} alt={alt} />
    <div>
      <div className="flex items-center gap-[10px] mb-[6px]">
        <span className="w-[30px] h-[30px] shrink-0 rounded-full bg-[#3DDC97] text-[#0B1026] font-[800] flex items-center justify-center">{n}</span>
        <span className="text-[18px] font-[700] text-white">{title}</span>
      </div>
      <P>{children}</P>
    </div>
  </div>
);

const Flow: FC = () => (
  <div className="flex items-stretch gap-[6px] text-[13px] font-[600] my-[12px]" aria-label="Connect, fill, schedule, posted">
    {['Connect channels', 'Fill the designer', 'Schedule', 'Posted everywhere'].map((s, i, a) => (
      <div key={s} className="flex items-center gap-[6px] flex-1 min-w-0">
        <div className={'flex-1 rounded-[10px] px-[8px] py-[8px] text-center leading-[1.25] ' + (i === a.length - 1 ? 'bg-[#3DDC97] text-[#0B1026]' : 'bg-[#232E66] text-white border border-[#E2B84A]/30')}>{s}</div>
        {i < a.length - 1 && <span className="text-[#E2B84A]" aria-hidden>›</span>}
      </div>
    ))}
  </div>
);

const What: FC = () => (
  <>
    <Img src="/postizar-hero.webp" alt="PostiZar as a postmaster hub sending posts out to many social channels" wide />
    <AiNote />
    <P>
      <span className="block mt-[14px] text-[20px] font-[700] text-white">Your posting desk. You make the content, PostiZar delivers it.</span>
    </P>
    <P>
      PostiZar is the View Buy It scheduler for social media. Connect your channels once, drop your
      posts into the post designer, pick the times, and PostiZar sends each post to every channel you chose.
      Think of it as your postmaster: it keeps the queue, watches the clock and does the posting.
    </P>
    <Flow />
    <H>Works with</H>
    <P>X, YouTube, LinkedIn, Facebook, Instagram, TikTok, Threads, Pinterest, Reddit and more. Each channel is connected with your own permission.</P>
    <H>Built to sit with the other View Buy It apps</H>
    <P>Make clips, captions and images in the other VBI apps, then bring them into the PostiZar designer to schedule them out.</P>
  </>
);

const How: FC = () => (
  <>
    <Flow />
    <AiNote />
    <Step n={1} title="Connect your platforms once" img="/postizar-connect.webp" alt="Keys plugging into channel sockets with green ticks">
      Click Add channel, pick a platform and log in on that platform's own page. It gives PostiZar a key with the
      permissions you approve. Your platform passwords never pass through PostiZar. Remove a channel any time.
    </Step>
    <Step n={2} title="Fill the post designer" img="/postizar-design.webp" alt="Content cards flowing into a weekly calendar">
      Write a caption, add images or video, and tweak the post for each channel if you like. Bring in clips,
      captions and graphics you made in other View Buy It apps.
    </Step>
    <Step n={3} title="Schedule it and let it go" img="/postizar-schedule.webp" alt="A clock and launch button sending posts to many channels">
      Pick a time or a slot in your calendar. At that time PostiZar posts to every channel you chose and marks each
      one done. Change or pause anything before it goes out.
    </Step>
  </>
);

const Benefits: FC = () => (
  <>
    <Img src="/postizar-celebrate.webp" alt="Three adult creators celebrating next to a full content calendar" wide />
    <AiNote />
    <div className="grid gap-[10px] sm:grid-cols-2 mt-[14px]">
      {[
        ['One calendar', 'Every channel and every post in one view, so nothing is forgotten.'],
        ['Fewer log-ins', 'Post to many platforms from one place instead of opening each app.'],
        ['Batch your week', 'Make a week of posts in one sitting, then let the schedule run.'],
        ['Steady presence', 'PostiZar works to publish your posts on schedule, even when you are busy.'],
        ['Tuned per platform', 'Adjust text and media for each channel before it posts.'],
        ['Room to grow', 'The Pro desk adds extra tools when you need them.'],
      ].map(([t, d]) => (
        <div key={t} className="rounded-[14px] bg-[#1A2352] border-s-[4px] border-[#3DDC97] p-[12px]">
          <div className="font-[700] text-white text-[15px]">{t}</div>
          <div className="text-[14px] text-[#DCD8F2] leading-[1.5]">{d}</div>
        </div>
      ))}
    </div>
    <Note />
  </>
);

const Resources: FC = () => (
  <>
    <H>Getting started in five steps</H>
    <ol className="list-decimal ps-[22px] text-[15px] leading-[1.7] text-[#DCD8F2]">
      <li>Create your account (email and password, or Google).</li>
      <li>Click Add channel and connect the first platform you use most.</li>
      <li>Open the post designer and write your first post.</li>
      <li>Pick a time, or add it to the next free slot.</li>
      <li>Check the calendar: posted items show as done.</li>
    </ol>
    <H>Questions people ask</H>
    {[
      ['Does it post by itself?', 'Yes. Once a post is scheduled, PostiZar sends it at that time. You do not need to be online.'],
      ['Do you see my social media passwords?', 'No. You log in on each platform\'s own page. PostiZar only keeps the access key the platform issues, and you can remove it any time.'],
      ['Can I post the same thing everywhere?', 'You can, but each platform has its own rules. Varying the text per channel and posting at a steady pace keeps your accounts in good standing.'],
      ['Are there posting limits?', 'Some platforms limit how many posts their connections may send each day or month. PostiZar works within the limits each platform sets.'],
      ['What is the Pro desk?', 'An extra workspace with added planning tools for heavier posting. Open it from the menu.'],
      ['Where are prices?', 'Paid plans are priced in Australian dollars and sold through viewbuyit.com.'],
    ].map(([q, a]) => (
      <details key={q} className="rounded-[12px] bg-[#1A2352] border border-[#2E3A7A] px-[12px] py-[10px] mb-[8px]">
        <summary className="cursor-pointer font-[600] text-white text-[15px]">{q}</summary>
        <div className="text-[14px] text-[#DCD8F2] leading-[1.55] mt-[6px]">{a}</div>
      </details>
    ))}
    <div className="flex flex-wrap gap-[10px] mt-[12px] text-[14px]">
      <a href="/pro/" className="rounded-[10px] px-[14px] py-[8px] bg-[#232E66] border border-[#E2B84A]/40 text-[#F3D27A] hover:text-white">Open the Pro desk</a>
      <a href="https://viewbuyit.com/" target="_blank" rel="noopener noreferrer" className="rounded-[10px] px-[14px] py-[8px] bg-[#232E66] border border-[#E2B84A]/40 text-[#F3D27A] hover:text-white">View Buy It</a>
      <a href="https://github.com/b2b45/postiz-app" target="_blank" rel="noopener noreferrer" className="rounded-[10px] px-[14px] py-[8px] bg-[#232E66] border border-[#E2B84A]/40 text-[#F3D27A] hover:text-white">Source code</a>
    </div>
  </>
);

const FullLinks: FC<{ terms?: boolean }> = ({ terms }) => (
  <p className="text-[13px] text-[#A9A4C9] mt-[16px] border-t border-[#2E3A7A] pt-[12px]">
    These PostiZar terms sit alongside the full View Buy It{' '}
    <a href="https://viewbuyit.com/terms/" target="_blank" rel="noopener noreferrer" className="underline text-[#F3D27A]">Terms</a>{' '}and{' '}
    <a href="https://viewbuyit.com/privacy/" target="_blank" rel="noopener noreferrer" className="underline text-[#F3D27A]">Privacy Policy</a>.
    {terms && ' If they differ from the View Buy It Terms, these terms apply to PostiZar.'}{' '}
    Last updated 10 December 2026.
  </p>
);

const Terms: FC = () => (
  <>
    <div className="rounded-[14px] bg-[#1A2352] border-s-[4px] border-[#3DDC97] p-[12px] mb-[6px]">
      <div className="font-[700] text-white">In short</div>
      <div className="text-[14px] text-[#DCD8F2] leading-[1.55]">You own your content. You follow each platform's rules. We keep PostiZar running and post what you schedule. Don't use it to spam.</div>
    </div>
    <H>1. What PostiZar is</H>
    <P>PostiZar is a social media scheduling service run by View Buy It (viewbuyit.com). It lets you connect your own social accounts, prepare posts and have them published at times you choose.</P>
    <H>2. Our fulfilment promise</H>
    <P>When you schedule a post to a connected channel, we will try to publish it at the time you set and show you whether it went through. If a platform rejects a post or a connection expires, we will show the error so you can fix it and try again.</P>
    <H>3. Your account</H>
    <P>Keep your log-in details safe and give accurate information. You are responsible for activity on your account. You must be old enough to hold accounts on the platforms you connect.</P>
    <H>4. Your content</H>
    <P>You keep ownership of everything you upload or write. You give us permission to store, process and send that content only to run the service for you. You confirm you have the rights to post it.</P>
    <H>5. Platform rules and limits</H>
    <P>Each platform (for example X, YouTube or LinkedIn) has its own terms, content rules and API limits. You must follow them. Platforms can change or limit their connections at any time, which may affect what PostiZar can do.</P>
    <H>6. Fair use and no spam</H>
    <P>Do not use PostiZar for spam, repeated duplicate posting, fake engagement, harassment, illegal content or anything that breaks a platform's rules. We may pause or close accounts that do. Except for serious misuse, we give notice and a chance to fix the problem first, and refund any unused prepaid time if we close your account.</P>
    <H>7. Prices and payment</H>
    <P>Paid plans are priced in Australian dollars (AUD) and sold through viewbuyit.com. Plan details are shown before you pay.</P>
    <H>8. Cancelling</H>
    <P>You can stop using PostiZar and cancel a paid plan at any time. Access continues to the end of the period you paid for. You can disconnect channels and ask us to delete your account data.</P>
    <H>9. The service</H>
    <P>We work to keep PostiZar available and secure, but it is provided as is. Your rights under the Australian Consumer Law are not affected, including the guarantees that our services will be provided with due care and skill and be fit for purpose. It may sometimes be down for maintenance or affected by the platforms it connects to. We do not promise any particular reach, followers or income. Results vary.</P>
    <H>10. Australian Consumer Law</H>
    <P>Nothing in these terms excludes, restricts or changes any right or remedy you have under the Australian Consumer Law or other law that cannot be excluded.</P>
    <H>11. Changes and contact</H>
    <P>We may update these terms and will show the new date here. If a change is material, we email you at least 30 days before it applies. If you do not agree, you can cancel before then and we refund the unused part of any prepaid period. For questions, use the contact page on viewbuyit.com.</P>
    <FullLinks terms />
  </>
);

const Privacy: FC = () => (
  <>
    <H>What we keep</H>
    <P>Your account email, the posts and media you add, your schedule, and the access keys platforms issue when you connect a channel.</P>
    <H>How we use it</H>
    <P>Only to run PostiZar for you: storing your posts, publishing them on schedule and showing you results. We do not sell your data.</P>
    <H>Your control</H>
    <P>Disconnect any channel at any time, which removes its key. Ask us to delete your account and data through the contact page on viewbuyit.com.</P>
    <FullLinks />
  </>
);

const BODY: Record<PanelId, FC> = {
  what: What,
  how: How,
  benefits: Benefits,
  resources: Resources,
  terms: Terms,
  privacy: Privacy,
};

export const PostizarInfo: FC = () => {
  const [menu, setMenu] = useState(false);
  const [panel, setPanel] = useState<PanelId | null>(null);
  const scroller = useRef<HTMLDivElement>(null);

  const open = useCallback((id: PanelId) => {
    setMenu(false);
    setPanel(id);
  }, []);

  useEffect(() => {
    const onOpen = (e: Event) => open((e as CustomEvent<PanelId>).detail);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenu(false);
        setPanel(null);
      }
    };
    window.addEventListener(EVENT, onOpen);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener(EVENT, onOpen);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
    document.body.style.overflow = panel ? 'hidden' : '';
  }, [panel]);

  const Body = panel ? BODY[panel] : null;
  const legal = panel === 'terms' || panel === 'privacy';

  return (
    <>
      <div className="fixed top-[14px] end-[14px] z-[80]" data-postizar-menu>
        <button
          type="button"
          aria-haspopup="menu"
          aria-expanded={menu}
          onClick={() => setMenu((m) => !m)}
          className="flex items-center gap-[8px] rounded-full ps-[14px] pe-[12px] h-[42px] bg-[#1F2A5E] border border-[#E2B84A]/60 text-white text-[14px] font-[600] shadow-[0_6px_20px_rgba(0,0,0,0.35)] hover:bg-[#283673]"
        >
          <span>Explore</span>
          <span className="flex flex-col gap-[4px]" aria-hidden>
            <span className="block w-[18px] h-[2px] bg-[#3DDC97] rounded" />
            <span className="block w-[18px] h-[2px] bg-[#E2B84A] rounded" />
            <span className="block w-[18px] h-[2px] bg-[#3DDC97] rounded" />
          </span>
        </button>
        {menu && (
          <div role="menu" className="absolute end-0 mt-[8px] w-[min(86vw,300px)] rounded-[16px] bg-[#18214A] border border-[#E2B84A]/40 shadow-[0_16px_40px_rgba(0,0,0,0.5)] p-[6px]">
            {MENU.map((m) => (
              <button key={m.id} role="menuitem" type="button" onClick={() => open(m.id)} className="w-full text-start rounded-[12px] px-[12px] py-[10px] hover:bg-[#232E66]">
                <div className="text-[15px] font-[600] text-white">{m.label}</div>
                <div className="text-[12px] text-[#A9A4C9]">{m.hint}</div>
              </button>
            ))}
            <a role="menuitem" href="/pro/" className="block rounded-[12px] px-[12px] py-[10px] hover:bg-[#232E66]">
              <div className="text-[15px] font-[600] text-[#F3D27A]">Pro desk</div>
              <div className="text-[12px] text-[#A9A4C9]">Extra planning tools</div>
            </a>
            <div className="grid grid-cols-2 gap-[6px] p-[6px]">
              <a href="/auth" className="text-center rounded-[10px] py-[9px] bg-[#3DDC97] text-[#0B1026] font-[700] text-[14px]">Create account</a>
              <a href="/auth/login" className="text-center rounded-[10px] py-[9px] border border-[#E2B84A]/60 text-white font-[600] text-[14px]">Log in</a>
            </div>
          </div>
        )}
      </div>

      {panel && Body && (
        <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-[#05081A]/75 backdrop-blur-[3px]" onClick={() => setPanel(null)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label={TITLES[panel]}
            data-postizar-panel={panel}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:w-[min(92vw,760px)] max-h-[92vh] flex flex-col rounded-t-[20px] sm:rounded-[20px] bg-[#131B40] border border-[#E2B84A]/45 text-white shadow-[0_20px_60px_rgba(0,0,0,0.6)]"
          >
            <div className="shrink-0 flex items-center gap-[10px] px-[16px] pt-[14px] pb-[10px] border-b border-[#2E3A7A]">
              <div className="flex-1 min-w-0">
                <div className="text-[12px] tracking-[1.5px] uppercase text-[#3DDC97] font-[700]">Posti<span className="text-[#E2B84A]">Zar</span></div>
                <div className="text-[19px] font-[700] truncate">{TITLES[panel]}</div>
              </div>
              <button type="button" aria-label="Close" data-postizar-close onClick={() => setPanel(null)} className="w-[38px] h-[38px] rounded-full bg-[#232E66] text-[20px] leading-none hover:bg-[#2E3A7A]">×</button>
            </div>
            {!legal && (
              <div className="shrink-0 flex gap-[6px] overflow-x-auto px-[16px] py-[10px] border-b border-[#2E3A7A]">
                {MENU.filter((m) => m.id !== 'terms').map((m) => (
                  <button key={m.id} type="button" onClick={() => open(m.id)} className={'shrink-0 whitespace-nowrap rounded-full px-[12px] py-[6px] text-[13px] font-[600] ' + (m.id === panel ? 'bg-[#3DDC97] text-[#0B1026]' : 'bg-[#232E66] text-white')}>
                    {m.label}
                  </button>
                ))}
              </div>
            )}
            <div ref={scroller} className="overflow-y-auto px-[16px] py-[14px] flex-1">
              <Body />
            </div>
            <div className="shrink-0 flex gap-[8px] px-[16px] py-[12px] border-t border-[#2E3A7A]">
              {legal ? (
                <button type="button" onClick={() => setPanel(null)} className="flex-1 rounded-[12px] py-[11px] bg-[#3DDC97] text-[#0B1026] font-[700]">Got it</button>
              ) : (
                <>
                  <a href="/auth" onClick={() => setPanel(null)} className="flex-1 text-center rounded-[12px] py-[11px] bg-[#3DDC97] text-[#0B1026] font-[700]">Create account</a>
                  <a href="/auth/login" onClick={() => setPanel(null)} className="flex-1 text-center rounded-[12px] py-[11px] border border-[#E2B84A]/60 font-[600]">Log in</a>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export const PostizarLegalLink: FC<{ id: 'terms' | 'privacy'; children: ReactNode }> = ({ id, children }) => (
  <button type="button" onClick={() => openPostizarPanel(id)} className="underline hover:font-bold" data-postizar-legal={id}>
    {children}
  </button>
);

export const PostizarHowButton: FC = () => (
  <button type="button" onClick={() => openPostizarPanel('how')} className="rounded-full px-[18px] py-[9px] bg-[#3DDC97] text-[#0B1026] font-[700] text-[15px] hover:brightness-110">
    See how it works
  </button>
);
