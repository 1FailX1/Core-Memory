<?php

namespace App\Tests\Api;

use App\Entity\MemoryType;
use Doctrine\ORM\EntityManagerInterface;
use Doctrine\ORM\Tools\SchemaTool;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\HttpFoundation\File\UploadedFile;

final class ApiTest extends WebTestCase
{
    private KernelBrowser $client;
    private int $eventTypeId;
    private int $periodTypeId;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $em = static::getContainer()->get(EntityManagerInterface::class);

        $metadata = $em->getMetadataFactory()->getAllMetadata();
        $tool = new SchemaTool($em);
        $tool->dropSchema($metadata);
        $tool->createSchema($metadata);

        $event = (new MemoryType())->setName('Major Event')->setKind(MemoryType::KIND_EVENT)->setPosition(0);
        $period = (new MemoryType())->setName('Minor Period')->setKind(MemoryType::KIND_PERIOD)->setPosition(1);
        $em->persist($event);
        $em->persist($period);
        $em->flush();
        $this->eventTypeId = $event->getId();
        $this->periodTypeId = $period->getId();
    }

    /** @return array<mixed> */
    private function request(string $method, string $uri, ?array $body = null): array
    {
        $this->client->request(
            $method,
            $uri,
            server: ['CONTENT_TYPE' => 'application/json'],
            content: null === $body ? null : json_encode($body),
        );
        $content = $this->client->getResponse()->getContent();

        return '' === $content ? [] : json_decode($content, true, flags: \JSON_THROW_ON_ERROR);
    }

    public function testCreateReadUpdateDeleteEntry(): void
    {
        $created = $this->request('POST', '/api/entries', [
            'title' => '  First day of school ',
            'typeId' => $this->eventTypeId,
            'dateStart' => '2012-09-03',
            'tags' => ['School', 'school', ' first '],
            'people' => ['Mum'],
            'place' => 'Vienna',
        ]);
        self::assertResponseStatusCodeSame(201);
        self::assertSame('First day of school', $created['title']);
        self::assertSame('2012-09-03', $created['dateStart']);
        self::assertSame(['School', 'first'], $created['tags']);
        self::assertSame('day', $created['datePrecision']);

        $updated = $this->request('PATCH', '/api/entries/'.$created['id'], [
            'typeId' => $this->periodTypeId,
            'dateEnd' => '2016-07-01',
            'datePrecision' => 'month',
        ]);
        self::assertResponseIsSuccessful();
        self::assertSame($this->periodTypeId, $updated['typeId'], 'changing the type must persist');
        self::assertSame('2016-07-01', $updated['dateEnd']);
        self::assertSame('First day of school', $updated['title'], 'untouched fields survive a partial update');

        $cleared = $this->request('PATCH', '/api/entries/'.$created['id'], ['dateEnd' => null]);
        self::assertNull($cleared['dateEnd'], 'an end date can be cleared');

        $this->request('DELETE', '/api/entries/'.$created['id']);
        self::assertResponseStatusCodeSame(204);
        $this->request('GET', '/api/entries/'.$created['id']);
        self::assertResponseStatusCodeSame(404);
    }

    public function testValidationErrorsAreReportedPerField(): void
    {
        $response = $this->request('POST', '/api/entries', [
            'title' => '',
            'typeId' => 9999,
            'dateStart' => '03.09.2012',
        ]);
        self::assertResponseStatusCodeSame(422);
        self::assertEqualsCanonicalizing(['title', 'typeId', 'dateStart'], array_keys($response['fields']));

        $response = $this->request('POST', '/api/entries', [
            'title' => 'Backwards',
            'typeId' => $this->periodTypeId,
            'dateStart' => '2020-05-01',
            'dateEnd' => '2020-04-01',
        ]);
        self::assertResponseStatusCodeSame(422);
        self::assertArrayHasKey('dateEnd', $response['fields']);

        self::assertSame([], $this->request('GET', '/api/entries'), 'nothing invalid was stored');
    }

    public function testFailedUpdateLeavesEntryUntouched(): void
    {
        $entry = $this->request('POST', '/api/entries', [
            'title' => 'Keep me', 'typeId' => $this->eventTypeId, 'dateStart' => '2020-01-01',
        ]);
        $this->request('PATCH', '/api/entries/'.$entry['id'], ['title' => 'Changed', 'dateStart' => 'nope']);
        self::assertResponseStatusCodeSame(422);

        self::assertSame('Keep me', $this->request('GET', '/api/entries/'.$entry['id'])['title']);
    }

    public function testEndDateIsDroppedForMoments(): void
    {
        $entry = $this->request('POST', '/api/entries', [
            'title' => 'A moment', 'typeId' => $this->eventTypeId,
            'dateStart' => '2020-01-01', 'dateEnd' => '2021-01-01',
        ]);
        self::assertNull($entry['dateEnd']);
    }

    public function testMalformedJsonIsRejectedAsJson(): void
    {
        $this->client->request('POST', '/api/entries', server: ['CONTENT_TYPE' => 'application/json'], content: '{nope');
        self::assertResponseStatusCodeSame(400);
        self::assertJson($this->client->getResponse()->getContent());
    }

    public function testSearchAndDateRange(): void
    {
        foreach ([
            ['title' => 'Bench 110kg', 'dateStart' => '2025-07-30', 'tags' => ['gym']],
            ['title' => 'Driving licence', 'dateStart' => '2026-02-06', 'description' => 'Passed first time'],
            ['title' => 'Übung', 'dateStart' => '2019-03-01', 'people' => ['Flo']],
        ] as $row) {
            $this->request('POST', '/api/entries', $row + ['typeId' => $this->eventTypeId]);
        }

        $titles = fn (array $rows) => array_column($rows, 'title');

        self::assertSame(['Übung', 'Bench 110kg', 'Driving licence'], $titles($this->request('GET', '/api/entries')));
        self::assertSame(['Bench 110kg'], $titles($this->request('GET', '/api/entries?q=GYM')));
        self::assertSame(['Driving licence'], $titles($this->request('GET', '/api/entries?q=first+time')));
        self::assertSame(['Übung'], $titles($this->request('GET', '/api/entries?q=flo')));
        self::assertSame(['Übung'], $titles($this->request('GET', '/api/entries?q=übung')));
        self::assertSame(['Bench 110kg'], $titles($this->request('GET', '/api/entries?from=2025-01-01&to=2025-12-31')));
    }

    public function testTypeLifecycle(): void
    {
        $type = $this->request('POST', '/api/types', ['name' => 'Dreams', 'color' => 'skyblue', 'shape' => 'diamond']);
        self::assertResponseStatusCodeSame(201);
        self::assertSame(2, $type['position']);

        $this->request('POST', '/api/types', ['name' => 'dreams']);
        self::assertResponseStatusCodeSame(422, 'names are unique regardless of case');

        $this->request('PATCH', '/api/types/'.$type['id'], ['kind' => 'sometimes']);
        self::assertResponseStatusCodeSame(422);

        $ordered = $this->request('PUT', '/api/types/order', ['ids' => [$type['id'], $this->periodTypeId]]);
        self::assertSame(['Dreams', 'Minor Period', 'Major Event'], array_column($ordered, 'name'));

        $entry = $this->request('POST', '/api/entries', [
            'title' => 'Flying', 'typeId' => $type['id'], 'dateStart' => '2024-01-01',
        ]);
        $this->request('DELETE', '/api/types/'.$type['id']);
        self::assertResponseStatusCodeSame(409, 'a type in use is not deleted silently');

        $this->request('DELETE', '/api/types/'.$type['id'].'?reassignTo='.$this->eventTypeId);
        self::assertResponseStatusCodeSame(204);
        self::assertSame($this->eventTypeId, $this->request('GET', '/api/entries/'.$entry['id'])['typeId']);
    }

    public function testSettings(): void
    {
        self::assertSame(['birthDate' => null], $this->request('GET', '/api/settings'));
        self::assertSame(['birthDate' => '2006-04-09'], $this->request('PUT', '/api/settings', ['birthDate' => '2006-04-09']));
        $this->request('PUT', '/api/settings', ['birthDate' => '2999-01-01']);
        self::assertResponseStatusCodeSame(422);
        self::assertSame(['birthDate' => null], $this->request('PUT', '/api/settings', ['birthDate' => null]));
    }

    public function testImageUploadAttachAndCleanup(): void
    {
        $uploadDir = static::getContainer()->getParameter('app.upload_dir');
        $source = tempnam(sys_get_temp_dir(), 'cm');
        // Smallest valid GIF.
        file_put_contents($source, base64_decode('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'));

        $this->client->request('POST', '/api/uploads', files: ['file' => new UploadedFile($source, 'pixel.gif', 'image/gif', null, true)]);
        self::assertResponseStatusCodeSame(201);
        $file = json_decode($this->client->getResponse()->getContent(), true)['file'];
        self::assertFileExists($uploadDir.'/'.$file);

        $entry = $this->request('POST', '/api/entries', [
            'title' => 'With picture', 'typeId' => $this->eventTypeId, 'dateStart' => '2020-01-01', 'images' => [$file],
        ]);
        self::assertSame([$file], $entry['images']);

        $this->request('PATCH', '/api/entries/'.$entry['id'], ['images' => ['../../.env']]);
        self::assertResponseStatusCodeSame(422, 'only uploaded files can be attached');

        $this->request('DELETE', '/api/entries/'.$entry['id']);
        self::assertFileDoesNotExist($uploadDir.'/'.$file, 'deleting a memory removes its pictures');

        $text = tempnam(sys_get_temp_dir(), 'cm');
        file_put_contents($text, '<?php echo "not an image";');
        $this->client->request('POST', '/api/uploads', files: ['file' => new UploadedFile($text, 'evil.gif', 'image/gif', null, true)]);
        self::assertResponseStatusCodeSame(422, 'content, not the claimed type, decides');
    }

    public function testExportImportRoundTrip(): void
    {
        $this->request('POST', '/api/entries', [
            'title' => 'Gymnasium', 'typeId' => $this->periodTypeId,
            'dateStart' => '2016-09-05', 'dateEnd' => '2020-07-03', 'tags' => ['school'],
        ]);
        $this->request('PUT', '/api/settings', ['birthDate' => '2006-04-09']);

        $export = $this->request('GET', '/api/export');
        self::assertSame('Minor Period', $export['entries'][0]['type']);

        $again = $this->request('POST', '/api/import', $export);
        self::assertSame(0, $again['createdEntries']);
        self::assertSame(1, $again['skippedDuplicates'], 'merging the same file twice adds nothing');

        $export['entries'][] = ['title' => 'New one', 'type' => 'Brand New Type', 'dateStart' => '2021-01-01'];
        $export['entries'][] = ['title' => '', 'type' => 'Major Event', 'dateStart' => '2021-01-01'];
        $replaced = $this->request('POST', '/api/import?mode=replace', $export);
        self::assertSame(2, $replaced['createdEntries']);
        self::assertCount(1, $replaced['failed']);

        self::assertCount(2, $this->request('GET', '/api/entries'));
        self::assertContains('Brand New Type', array_column($this->request('GET', '/api/types'), 'name'));
        self::assertSame('2006-04-09', $this->request('GET', '/api/settings')['birthDate']);

        $this->request('POST', '/api/import', ['hello' => 'world']);
        self::assertResponseStatusCodeSame(422);
    }
}
