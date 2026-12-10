import { getT } from '@gitroom/react/translation/get.translation.service.backend';

export const dynamic = 'force-dynamic';
import { ReactNode } from 'react';
import loadDynamic from 'next/dynamic';
import { AttributionComponent } from '@gitroom/frontend/components/auth/attribution.component';
import { LogoTextComponent } from '@gitroom/frontend/components/ui/logo-text.component';
import { MantineWrapper } from '@gitroom/react/helpers/mantine.wrapper';
import { Toaster } from '@gitroom/react/toaster/toaster';
import { PostizarInfo, PostizarHowButton } from '@gitroom/frontend/components/auth/postizar.info';
const ReturnUrlComponent = loadDynamic(() => import('./return.url.component'));
export default async function AuthLayout({
  children,
}: {
  children: ReactNode;
}) {
  const t = await getT();

  return (
    <MantineWrapper>
      <Toaster />
      <PostizarInfo />
      <div className="bg-[radial-gradient(circle_at_85%_0%,#1D2A66_0%,#0F1633_45%,#0D1330_100%)] flex flex-1 p-[12px] gap-[12px] min-h-screen w-screen text-white">
        {/*<style>{`html, body {overflow-x: hidden;}`}</style>*/}
        <ReturnUrlComponent />
        <AttributionComponent />
        <div className="flex flex-col py-[40px] px-[20px] flex-1 lg:w-[600px] lg:flex-none rounded-[12px] text-white p-[12px] bg-[#17204A] border border-[#E2B84A]/30 shadow-[inset_0_3px_0_#3DDC97]">
          <div className="w-full max-w-[440px] mx-auto justify-center gap-[20px] h-full flex flex-col text-white">
            <LogoTextComponent />
            <div className="lg:hidden flex items-center gap-[12px] rounded-[14px] bg-[#1F2A5E] border border-[#3DDC97]/40 p-[10px]">
              <img src="/postizar-hero.webp" alt="" width={1200} height={675} className="w-[96px] h-auto rounded-[10px] shrink-0" />
              <div className="flex flex-col gap-[6px] min-w-0">
                <div className="text-[14px] leading-[1.35] text-[#E6E2F7]">Plan once. Post to every channel. PostiZar does the posting for you.</div>
                <div><PostizarHowButton /></div>
              </div>
            </div>
            <div className="flex">{children}</div>
          </div>
        </div>
        <div className="flex-1 hidden lg:flex flex-col items-center justify-center rounded-[12px] border border-[#E2B84A]/40 bg-[radial-gradient(circle_at_30%_20%,#4A27A8_0%,#18214A_55%,#0F1633_100%)] px-[48px]">
          <div className="text-center max-w-[560px] flex flex-col gap-[18px]">
            <div className="text-[48px] font-[700] tracking-[0.5px]">
              Posti<span className="text-[#E2B84A]">Zar</span>
            </div>
            <img src="/postizar-hero.webp" alt="PostiZar sending posts out to many social channels" width={1200} height={675} className="w-full h-auto rounded-[16px] border border-[#E2B84A]/30" />
            <div className="h-[3px] w-[120px] mx-auto bg-[linear-gradient(90deg,#E2B84A,#3DDC97)] rounded" />
            <div className="text-[26px] font-[600]">
              Plan once. Post to every channel.
            </div>
            <div className="text-[17px] text-[#C9C3E6] leading-[1.6]">
              The View Buy It posting desk. Connect your channels, schedule
              your posts and keep your whole content calendar in one place.
            </div>
            <div className="flex justify-center"><PostizarHowButton /></div>
            <div className="flex gap-[20px] justify-center text-[15px] text-[#E2B84A]">
              <a href="/pro/" className="underline hover:text-white">Pro desk</a>
              <a href="https://github.com/b2b45/postiz-app" target="_blank" rel="noopener noreferrer" className="underline hover:text-white">Source code</a>
            </div>
          </div>
        </div>
      </div>
    </MantineWrapper>
  );
}
