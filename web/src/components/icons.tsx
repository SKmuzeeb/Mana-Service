import { Baby, Bike, BookOpen, Bug, Building2, Cable, Camera, Car, ChefHat, Computer, Cpu, Droplets, Dumbbell, Fan, FileText, Flower2, GraduationCap, Hammer, HandHelping, HeartPulse, House, KeyRound, Laptop, Leaf, Lightbulb, Monitor, Music, Package, PaintRoller, PartyPopper, PawPrint, Plug, Printer, Refrigerator, Scissors, Shirt, ShowerHead, Smartphone, Sofa, Sparkles, Sprout, Stethoscope, Tractor, TreePine, Truck, Tv, Utensils, WashingMachine, Wheat, Wrench, Zap, type LucideIcon } from '@/components/pictures';
import { cn } from '@/lib/utils';

/** Icons that an administrator can give a category. The saved value is the key. */
export const CATEGORY_ICONS: Record<string, LucideIcon> = {
  house: House, wrench: Wrench, hammer: Hammer, droplets: Droplets, 'shower-head': ShowerHead, zap: Zap, plug: Plug, lightbulb: Lightbulb, fan: Fan, sparkles: Sparkles, 'paint-roller': PaintRoller, sofa: Sofa, 'key-round': KeyRound, bug: Bug, 'building-2': Building2,
  smartphone: Smartphone, laptop: Laptop, computer: Computer, monitor: Monitor, tv: Tv, cpu: Cpu, cable: Cable, printer: Printer, camera: Camera, refrigerator: Refrigerator, 'washing-machine': WashingMachine,
  bike: Bike, car: Car, truck: Truck, package: Package, tractor: Tractor, wheat: Wheat, sprout: Sprout, leaf: Leaf, 'tree-pine': TreePine, 'flower-2': Flower2, 'paw-print': PawPrint,
  scissors: Scissors, shirt: Shirt, 'graduation-cap': GraduationCap, 'book-open': BookOpen, music: Music, 'heart-pulse': HeartPulse, stethoscope: Stethoscope, baby: Baby, dumbbell: Dumbbell, 'chef-hat': ChefHat, utensils: Utensils, 'party-popper': PartyPopper, 'file-text': FileText, 'hand-helping': HandHelping,
};
export function CategoryIcon({ name, className }: { name?: string | null; className?: string }) { const I = CATEGORY_ICONS[name ?? ''] ?? Wrench; return <I className={className} />; }
/** Service picture, or its category icon on a soft tile when no picture has been uploaded. */
export function Thumb({ src, icon, className }: { src?: string | null; icon?: string | null; className?: string }) {
  return src ? <img src={src} alt="" loading="lazy" className={cn('size-10 shrink-0 rounded-lg border object-cover', className)} />
    : <span className={cn('grid size-10 shrink-0 place-items-center rounded-lg bg-sand text-brand', className)}><CategoryIcon name={icon} className="size-[60%]" /></span>;
}
