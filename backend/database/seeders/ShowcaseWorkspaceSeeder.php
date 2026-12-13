<?php

namespace Database\Seeders;

use App\Models\Favorite;
use App\Models\FavoriteItem;
use App\Models\Project;
use Carbon\CarbonImmutable;
use Illuminate\Database\Connection;
use RuntimeException;

final class ShowcaseWorkspaceSeeder extends ShowcaseSeeder
{
    public const PROJECTS = 600;

    protected function populate(Connection $connection, CarbonImmutable $anchor): void
    {
        $name = $connection->getName();
        $customers = self::showcaseCustomers($connection);
        $catalog = self::publishedCatalog($connection);
        if ($customers->isEmpty() || $catalog->every(fn ($listings) => $listings->isEmpty())) {
            throw new RuntimeException('Showcase workspaces require active customers and public catalog records.');
        }

        foreach (range(1, self::PROJECTS) as $number) {
            $customer = $customers[($number * 7) % $customers->count()];
            $created = max($customer->created_at->toImmutable(), $anchor->subDays(4 + ($number * 13) % 1400));
            $updated = min($anchor, $created->addDays(3));
            $arabic = $customer->locale === 'ar';
            $subject = $arabic ? 'حملة تصوير للمنتجات' : 'Product campaign';
            $status = ['draft', 'in_progress', 'completed', 'archived', 'in_progress'][$number % 5];
            Project::on($name)->withTrashed()->updateOrCreate(
                ['customer_id' => $customer->id, 'title' => sprintf('[Showcase %03d] %s', $number, $subject)],
                ['status' => $status, 'brief' => $arabic ? 'تصوير مجموعة منتجات محلية وإعداد ملفات للنشر التجاري.' : 'Photograph a small product collection for the seasonal shop launch.',
                    'objective' => $arabic ? 'إطلاق المجموعة الجديدة' : 'Introduce the seasonal collection',
                    'target_channels' => ['website', 'social'], 'planned_deliverables' => ['Edited stills'],
                    'budget' => sprintf('%d.000', 160 + ($number % 60) * 25),
                    'target_delivery_date' => $created->addDays(14)->toDateString(),
                    'created_at' => $created, 'updated_at' => $updated, 'deleted_at' => null],
            );
        }

        $fields = ['spaces' => 'space_id', 'services' => 'service_id', 'packages' => 'package_id'];
        foreach ($customers as $position => $customer) {
            if ($position % 4 !== 0) {
                continue;
            }
            $saved = $anchor->subDays($position % 45);
            if ($saved < $customer->created_at) {
                continue;
            }
            $favorite = Favorite::on($name)->firstOrNew(['user_id' => $customer->id]);
            if (! $favorite->exists) {
                $favorite->forceFill(['created_at' => $saved, 'updated_at' => $saved])->save();
            }
            foreach ($fields as $type => $field) {
                $listings = $catalog->get($type);
                if ($listings->isEmpty()) {
                    continue;
                }
                $count = $position === 0 ? min(35, $listings->count()) : min(3, $listings->count());
                for ($index = 0; $index < $count; $index++) {
                    $listing = $listings[($position + $index) % $listings->count()];
                    $date = max($favorite->created_at->toImmutable(), $listing->created_at->toImmutable(), $saved);
                    FavoriteItem::on($name)->updateOrCreate(['favorite_id' => $favorite->id, $field => $listing->id],
                        ['sort_order' => $index, 'created_at' => $date, 'updated_at' => $date]);
                }
            }
        }
    }
}
