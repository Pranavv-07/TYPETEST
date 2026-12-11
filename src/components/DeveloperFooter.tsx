import React from 'react';
import { Phone, Mail, Linkedin, Code2 } from 'lucide-react';

export const DeveloperFooter: React.FC = () => {
  return (
    <footer className="mt-auto border-t border-[#282F3A] bg-[#101214] text-[#BABABA] py-8 px-4 font-sans relative overflow-hidden">
      {/* Subtle blue accent hairline */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-3/4 h-[1px] bg-gradient-to-r from-transparent via-[#39C0FA]/50 to-transparent" />

      <div className="max-w-6xl mx-auto flex flex-col md:flex-row items-center justify-between gap-6">
        {/* Branding & Attribution */}
        <div className="text-center md:text-left space-y-1.5">
          <div className="flex items-center justify-center md:justify-start gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-mono font-medium text-[#39C0FA]">
              <Code2 className="w-3.5 h-3.5" />
              Developed by Pranav Vedula | 24B11CS355
            </span>
          </div>
          <p className="text-xs text-[#808080]">
            TYPETEST · Speed Assessment & Touch Typing Platform
          </p>
        </div>

        {/* Connect With Me Details */}
        <div className="flex flex-wrap items-center justify-center gap-3">
          {/* Phone */}
          <a
            href="tel:8179344043"
            title="Call Developer"
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#1C242F] border border-[#282F3A] text-[#F0F3F4] hover:text-[#39C0FA] hover:border-[#39C0FA]/40 hover:bg-[#22272E] transition-all text-xs font-medium group"
          >
            <div className="w-6 h-6 rounded-lg bg-[#39C0FA]/10 flex items-center justify-center text-[#39C0FA] group-hover:scale-110 transition-transform">
              <Phone className="w-3.5 h-3.5" />
            </div>
            <span className="font-mono">8179344043</span>
          </a>

          {/* Email */}
          <a
            href="mailto:vedulapranav@gmail.com"
            title="Email Developer"
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#1C242F] border border-[#282F3A] text-[#F0F3F4] hover:text-[#39C0FA] hover:border-[#39C0FA]/40 hover:bg-[#22272E] transition-all text-xs font-medium group"
          >
            <div className="w-6 h-6 rounded-lg bg-[#39C0FA]/10 flex items-center justify-center text-[#39C0FA] group-hover:scale-110 transition-transform">
              <Mail className="w-3.5 h-3.5" />
            </div>
            <span className="font-mono">vedulapranav@gmail.com</span>
          </a>

          {/* LinkedIn */}
          <a
            href="https://www.linkedin.com/in/pranavvedula/"
            target="_blank"
            rel="noopener noreferrer"
            title="Connect on LinkedIn"
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#03519B]/20 border border-[#39C0FA]/30 text-[#39C0FA] hover:bg-[#03519B]/35 hover:border-[#39C0FA]/60 transition-all text-xs font-semibold group"
          >
            <div className="w-6 h-6 rounded-lg bg-[#03519B]/30 flex items-center justify-center text-[#39C0FA] group-hover:scale-110 transition-transform">
              <Linkedin className="w-3.5 h-3.5" />
            </div>
            <span>LinkedIn Profile</span>
          </a>
        </div>
      </div>
    </footer>
  );
};
