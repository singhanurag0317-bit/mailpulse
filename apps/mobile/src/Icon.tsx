import React, {useState} from 'react';
import {Image, Text} from 'react-native';
import {icons} from './icons';

type IconProps = { name: keyof typeof icons; color: string; size: number };

// Primary controls also have permanent text labels. If an image fails to decode,
// use a system-font label for the remaining icon-only actions.
const fallback: Partial<Record<IconProps['name'], string>> = {
  'trash-2': 'Delete', 'x-circle': 'Clear', x: 'Close',
  circle: 'Done', 'check-circle': 'Undo', check: 'Yes',
};

export function Icon({name, color, size}: IconProps) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return fallback[name] ? <Text style={{color, fontSize:13, fontWeight:'600'}}>{fallback[name]}</Text> : null;
  }
  return (
    <Image accessible={false} source={icons[name]} resizeMode="contain"
      style={{width:size, height:size, tintColor:color, flexShrink:0}}
      onError={() => setFailed(true)} />
  );
}
