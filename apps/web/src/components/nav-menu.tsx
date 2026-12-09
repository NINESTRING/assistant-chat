'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CalendarIcon, DumbbellIcon, HouseIcon, NotebookPenIcon, WalletIcon } from 'lucide-react';
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from '@/components/ui/sidebar';
import { isActivePath, NAV_ITEMS } from './nav';

const ICONS = { '/': HouseIcon, '/spending': WalletIcon, '/diary': NotebookPenIcon, '/workouts': DumbbellIcon, '/schedules': CalendarIcon };

export function NavMenu() {
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();
  return (
    <SidebarMenu>
      {NAV_ITEMS.map(({ href, label }) => {
        const Icon = ICONS[href];
        const active = isActivePath(pathname, href);
        return (
          <SidebarMenuItem key={href}>
            <SidebarMenuButton
              isActive={active}
              render={<Link href={href} aria-current={active ? 'page' : undefined} onClick={() => setOpenMobile(false)} />}
            >
              <Icon />
              <span>{label}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        );
      })}
    </SidebarMenu>
  );
}
