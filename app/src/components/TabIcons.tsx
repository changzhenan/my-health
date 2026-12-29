import { AppIcon, type IconProps } from "../icons";

type TabIconProps = IconProps & { active?: boolean };

export function SummaryTabIcon({ size = 22, ...props }: TabIconProps) {
  return <AppIcon name="SummaryTabIcon" size={size} {...props} />;
}

export function TrainingTabIcon({ size = 22, ...props }: TabIconProps) {
  return <AppIcon name="TrainingTabIcon" size={size} {...props} />;
}

export function ActivitiesTabIcon({ size = 22, ...props }: TabIconProps) {
  return <AppIcon name="ActivitiesTabIcon" size={size} {...props} />;
}
