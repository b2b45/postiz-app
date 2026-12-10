import { getT } from '@gitroom/react/translation/get.translation.service.backend';

export const dynamic = 'force-dynamic';
import { ReactNode } from 'react';
import loadDynamic from 'next/dynamic';
import { AttributionComponent } from '@gitroom/frontend/components/auth/attribution.component';
import { LogoTextComponent } from '@gitroom/frontend/components/ui/logo-text.component';
import { MantineWrapper } from '@gitroom/react/helpers/mantine.wrapper';
import { Toaster } from '@gitroom/react/toaster/toaster';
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
      <div className="bg-[#0B1026] flex flex-1 p-[12px] gap-[12px] min-h-screen w-screen text-white">
        {/*<style>{`html, body {overflow-x: hidden;}`}</style>*/}
        <ReturnUrlComponent />
        <AttributionComponent />
        <div className="flex flex-col py-[40px] px-[20px] flex-1 lg:w-[600px] lg:flex-none rounded-[12px] text-white p-[12px] bg-[#131A3A] border border-[#E2B84A]/25">
          <div className="w-full max-w-[440px] mx-auto justify-center gap-[20px] h-full flex flex-col text-white">
            <LogoTextComponent />
            <div className="flex">{children}</div>
          </div>
        </div>
        <div className="flex-1 hidden lg:flex flex-col items-center justify-center rounded-[12px] border border-[#E2B84A]/40 bg-[radial-gradient(circle_at_30%_20%,#3B1C8C_0%,#131A3A_55%,#0B1026_100%)] px-[48px]">
          <div className="text-center max-w-[560px] flex flex-col gap-[18px]">
            <div className="text-[48px] font-[700] tracking-[0.5px]">
              Posti<span className="text-[#E2B84A]">Zar</span>
            </div>
            <div className="h-[2px] w-[120px] mx-auto bg-[#E2B84A]" />
            <div className="text-[26px] font-[600]">
              Plan once. Post to every channel.
            </div>
            <div className="text-[17px] text-[#C9C3E6] leading-[1.6]">
              The View Buy It posting desk. Connect your channels, schedule
              your posts and keep your whole content calendar in one place.
            </div>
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
