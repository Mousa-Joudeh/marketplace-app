<?php

namespace Database\Seeders;

use App\Models\ProviderProfile;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Database\Connection;
use Illuminate\Support\Str;

final class ShowcaseAccountsSeeder extends ShowcaseSeeder
{
    private const PEOPLE = [
        ['Layla', 'ليلى'], ['Omar', 'عمر'], ['Nour', 'نور'], ['Yazan', 'يزن'], ['Rana', 'رنا'],
        ['Tariq', 'طارق'], ['Salma', 'سلمى'], ['Zaid', 'زيد'], ['Lina', 'لينا'], ['Samir', 'سمير'],
        ['Dana', 'دانا'], ['Kareem', 'كريم'], ['Hala', 'هالة'], ['Faris', 'فارس'], ['Rima', 'ريما'],
        ['Sami', 'سامي'], ['Mira', 'ميرا'], ['Nabil', 'نبيل'], ['Maya', 'مايا'], ['Anas', 'أنس'],
        ['Ruba', 'ربى'], ['Laith', 'ليث'], ['Farah', 'فرح'], ['Iyad', 'إياد'], ['Dima', 'ديما'],
        ['Joud', 'جود'], ['Adam', 'آدم'], ['Malak', 'ملك'], ['Rami', 'رامي'], ['Dalia', 'داليا'],
        ['Khaled', 'خالد'], ['Aseel', 'أسيل'],
    ];

    private const FAMILIES = [
        ['Nassar', 'نصار'], ['Haddad', 'حداد'], ['Khoury', 'خوري'], ['Salameh', 'سلامة'],
        ['Hamdan', 'حمدان'], ['Awad', 'عوض'], ['Khalil', 'خليل'], ['Qasem', 'قاسم'],
        ['Najjar', 'نجار'], ['Rashdan', 'رشدان'], ['Shahin', 'شاهين'], ['Toukan', 'طوقان'],
        ['Fakhoury', 'فاخوري'], ['Rumman', 'رمان'], ['Zein', 'زين'], ['Masri', 'مصري'],
    ];

    private const CITIES = ['Amman', 'Irbid', 'Zarqa', 'Aqaba', 'Madaba', 'Salt', 'Jerash', 'Karak'];

    private const SPECIALTIES = [
        ['Product photography and tabletop lighting', 'تصوير المنتجات وإضاءة الطاولات'],
        ['Editorial portraits in natural light', 'بورتريه تحريري بإضاءة طبيعية'],
        ['Documentary production and location sound', 'إنتاج وثائقي وتسجيل صوت ميداني'],
        ['Podcast recording and dialogue editing', 'تسجيل البودكاست وتحرير الحوار'],
        ['Food styling and commercial stills', 'تنسيق وتصوير الطعام للإعلانات'],
        ['Short-form editing and motion graphics', 'مونتاج المقاطع القصيرة والموشن جرافيك'],
        ['Event coverage and multicamera production', 'تغطية الفعاليات والإنتاج متعدد الكاميرات'],
        ['Art direction and branded sets', 'الإخراج الفني وتصميم الديكورات للعلامات التجارية'],
    ];

    public static function accounts(CarbonImmutable $asOf): iterable
    {
        yield self::account('admin', 1, 'admin', $asOf->subYears(8));

        foreach (range(1, 1000) as $number) {
            yield self::account('customer', $number, 'customer', self::cohortDate($asOf, $number, 1000));
        }

        foreach (range(1, 230) as $number) {
            $operational = $number <= 210;
            $scenario = $operational ? 0 : (($number - 211) % 5) + 1;
            $type = ($number <= 150 || ($number > 210 && $number % 2 === 1)) ? 'individual' : 'business';
            $account = self::account('provider', $number, 'provider', $operational
                ? self::cohortDate($asOf, $number, 210)
                : $asOf->subDays($number - 208));

            if ($scenario === 4) {
                $account['user']['status'] = 'suspended';
            } elseif ($scenario === 5) {
                $account['user']['email_verified_at'] = null;
            }

            $date = $account['user']['created_at'];
            $arabic = $account['user']['locale'] === 'ar';
            $craft = self::SPECIALTIES[($number - 1) % count(self::SPECIALTIES)][$arabic ? 1 : 0];
            $name = $account['user']['name'];
            $display = $type === 'business' ? ($arabic ? 'استوديو '.$name : $name.' Studio') : $name;
            $approval = match ($scenario) {
                1 => 'draft',
                2 => 'pending',
                3 => 'rejected',
                default => 'approved',
            };
            $account['profile'] = [
                'slug' => self::providerSlug($number),
                'provider_type' => $type,
                'display_name' => $display,
                'legal_name' => $name,
                'business_legal_name' => $type === 'business' ? $display : null,
                'business_registration_number' => $type === 'business' ? sprintf('SHOW-%04d', $number) : null,
                'city' => $account['user']['city'],
                'tagline' => $craft,
                'bio' => $number % 3 === 0 ? null : ($arabic
                    ? "$craft. نعمل مع فرق صغيرة على مشاريع محلية ونرتب جلسات التحضير قبل التصوير."
                    : "$craft. We work with small teams on local productions and agree the shot list before the session."),
                'approval_status' => $approval,
                'submitted_at' => $approval === 'draft' ? null : $date,
                'reviewed_at' => in_array($approval, ['approved', 'rejected'], true) ? $date : null,
                'application_revision' => $approval === 'draft' ? 0 : 1,
                'created_at' => $date,
                'updated_at' => $date,
                'deleted_at' => null,
            ];
            yield $account;
        }
    }

    public static function providerSlug(int $number): string
    {
        return sprintf('showcase-provider-%03d', $number);
    }

    private static function account(string $group, int $number, string $role, CarbonImmutable $date): array
    {
        $offset = $number - 1 + ($group === 'provider' ? 179 : 0);
        $language = $offset % 2;
        $offset = intdiv($offset, 2);
        $first = self::PEOPLE[$offset % count(self::PEOPLE)][$language];
        $last = self::FAMILIES[intdiv($offset, count(self::PEOPLE)) % count(self::FAMILIES)][$language];

        return ['user' => [
            'email' => sprintf('%s-%04d@capture-showcase.invalid', $group, $number),
            'name' => "$first $last",
            'first_name' => $first,
            'last_name' => $last,
            'locale' => $language === 1 ? 'ar' : 'en',
            'city' => self::CITIES[$offset % count(self::CITIES)],
            'role' => $role,
            'status' => $group === 'customer' && $number % 53 === 0 ? 'suspended' : 'active',
            'email_verified_at' => $group === 'customer' && $number % 19 === 0 ? null : $date,
            'created_at' => $date,
            'updated_at' => $date,
            'deleted_at' => null,
        ]];
    }

    private static function cohortDate(CarbonImmutable $anchor, int $number, int $total): CarbonImmutable
    {
        $recent = intdiv($total, 3);
        if ($number > $total - $recent) {
            return $anchor->subDays(($number - 1) % 90);
        }

        return $anchor->subYears(8)->addDays(intdiv(($number - 1) * 2820, $total - $recent));
    }

    protected function populate(Connection $connection, CarbonImmutable $anchor): void
    {
        foreach (self::accounts($anchor) as $account) {
            $attributes = $account['user'];
            $user = User::on($connection->getName())->withTrashed()->firstOrNew(['email' => $attributes['email']]);
            if (! $user->exists) {
                $user->password = Str::random(48);
            }
            $user->forceFill($attributes)->save();

            if (isset($account['profile'])) {
                $profile = $account['profile'];
                ProviderProfile::on($connection->getName())->withTrashed()->updateOrCreate(
                    ['slug' => $profile['slug']],
                    ['user_id' => $user->id] + $profile,
                );
            }
        }
    }
}
