import {
  LayoutDashboard,
  Receipt,
  CalendarDays,
  Package,
  Settings,
  Mail,
  Send,
  FileText,
  Users,
  History,
  Music,
  BookUser,
  CalendarX,
  LayoutTemplate,
  Globe,
  QrCode,
  Store,
  Megaphone,
  ChefHat,
  Printer,
  Clock,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { UserRole } from "@lions/db";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  roles: UserRole[];
  /** Alleen relevant voor ticketverkoop: verborgen zolang er geen zichtbaar evenement
   * (Event.isVisible) met ticketproducten is. */
  ticketsOnly?: boolean;
  /** Toegang instelbaar (admin → Voorspelling → Instellingen); `roles` is dan de bovengrens. */
  forecast?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard, roles: ["ADMIN", "FINANCE", "EDITOR"] },
  { href: "/orders", label: "Bestellingen", icon: Receipt, roles: ["ADMIN", "FINANCE"] },
  { href: "/events", label: "Evenementen", icon: CalendarDays, roles: ["ADMIN"] },
  { href: "/annulering", label: "Annulering", icon: CalendarX, roles: ["ADMIN", "FINANCE"], ticketsOnly: true },
  { href: "/products", label: "Producten", icon: Package, roles: ["ADMIN", "FINANCE"] },
  { href: "/afdrukken", label: "Afdrukken", icon: Printer, roles: ["ADMIN", "FINANCE"] },
  { href: "/tijdslots", label: "Tijdslots afhalen", icon: Clock, roles: ["ADMIN", "FINANCE"] },
  { href: "/kraamverkopen", label: "Kraamverkopen", icon: Store, roles: ["ADMIN", "FINANCE"] },
  { href: "/kasbeheer", label: "Kasbeheer", icon: Wallet, roles: ["ADMIN"] },
  {
    href: "/voorspelling",
    label: "Voorspelling & bakker",
    icon: ChefHat,
    roles: ["ADMIN", "FINANCE", "EDITOR", "DOOR_STAFF"],
    forecast: true,
  },
  { href: "/verkopers", label: "Verkopers (kraam)", icon: QrCode, roles: ["ADMIN"] },
  { href: "/song-requests", label: "Muziekverzoeken", icon: Music, roles: ["ADMIN", "EDITOR"], ticketsOnly: true },
  { href: "/settings", label: "Instellingen", icon: Settings, roles: ["ADMIN", "FINANCE"] },
  { href: "/content/emails", label: "E-mailtemplates", icon: Mail, roles: ["ADMIN", "EDITOR"] },
  { href: "/paginabouwer", label: "Paginabouwer", icon: LayoutTemplate, roles: ["ADMIN", "EDITOR"] },
  { href: "/website", label: "Website", icon: Globe, roles: ["ADMIN", "EDITOR"] },
  { href: "/campagnes", label: "Campagnelinks", icon: Megaphone, roles: ["ADMIN", "EDITOR", "FINANCE"] },
  { href: "/content/pages", label: "Paginabeheer", icon: FileText, roles: ["ADMIN", "EDITOR"] },
  { href: "/contacts", label: "Adresboek", icon: BookUser, roles: ["ADMIN", "EDITOR"] },
  { href: "/mailings", label: "Mailings", icon: Send, roles: ["ADMIN", "EDITOR"] },
  { href: "/users", label: "Gebruikers", icon: Users, roles: ["ADMIN"] },
  { href: "/audit-log", label: "Audit-log", icon: History, roles: ["ADMIN"] },
];
