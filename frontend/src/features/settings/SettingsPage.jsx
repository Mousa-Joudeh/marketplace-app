import { PageHeading } from '@/components/layout/PageHeading'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useId } from 'react'
import { sidebarModes, usePreferences } from '@/app/providers/Preferences'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { SunMoon } from 'lucide-react'

const themes = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
]

export function ThemeMenu() {
  const { preferences, update } = usePreferences()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
        <SunMoon aria-hidden="true" size={16} /> Theme
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup value={preferences.theme} onValueChange={value => update('theme', value)}>
          {themes.map(({ value, label }) => (
            <DropdownMenuRadioItem key={value} value={value}>{label}</DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function ThemeSelect() {
  const id = useId()
  const { preferences, update } = usePreferences()
  return (
    <div className="flex items-center justify-between gap-4">
      <Label htmlFor={id}>Theme</Label>
      <Select items={themes} value={preferences.theme} onValueChange={value => update('theme', value)}>
        <SelectTrigger id={id}><SelectValue /></SelectTrigger>
        <SelectContent>
          {themes.map(({ value, label }) => (
            <SelectItem key={value} value={value}>{label}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

export function SettingsPage() {
  return (
    <section className="max-w-xl space-y-6">
      <PageHeading title="Settings" description="Customize the dashboard’s appearance, accessibility, and sidebar." />
      <Card>
        <CardHeader><CardTitle>Appearance and accessibility</CardTitle></CardHeader>
        <CardContent><PreferenceControls /></CardContent>
      </Card>
    </section>
  )
}

export function PreferenceControls() {
  const { preferences, update } = usePreferences()
  const id = useId()
  return (
    <div className="space-y-4">
          <ThemeSelect />
          {[
            ['compact', 'Compact layout'],
            ['contrast', 'High contrast'],
            ['reduceMotion', 'Reduce motion'],
          ].map(([key, label]) => (
            <div key={key} className="flex items-center justify-between gap-4 border-t pt-4">
              <Label htmlFor={id + key}>{label}</Label>
              <Checkbox id={id + key} checked={preferences[key]}
                onCheckedChange={checked => update(key, checked)} />
            </div>
          ))}
      <div className="hidden space-y-3 border-t pt-4 md:block">
        <p id={id + 'sidebar'} className="text-sm font-semibold">Default desktop sidebar</p>
        <RadioGroup aria-labelledby={id + 'sidebar'} value={preferences.sidebar}
          onValueChange={value => update('sidebar', value)}>
          {Object.entries(sidebarModes).map(([value, label]) => (
            <div key={value} className="flex items-center gap-2">
              <RadioGroupItem id={id + value} value={value} />
              <Label htmlFor={id + value}>{label}</Label>
            </div>
          ))}
        </RadioGroup>
      </div>
    </div>
  )
}
