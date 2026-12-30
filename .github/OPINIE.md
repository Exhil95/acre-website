# Opinie klientów ACRE

Formularz i lista są na stronie głównej pod adresem https://acreworks.pl/#opinie. Każdy może wysłać ocenę i komentarz. Wpisy nie mają oznaczenia potwierdzonego zakupu.

## Moderacja

1. Otwórz wiadomość „ACRE | Nowa opinia do moderacji” na kontakt@acreworks.pl. Sprawdź, czy link prowadzi do https://acreworks.pl/moderacja.html i zawiera fragment po znaku #.
2. Przeczytaj opinię w podglądzie. Użyj przycisku „Opublikuj” albo „Odrzuć i usuń”. Odrzucenie usuwa wpis trwale. Do czasu decyzji wpis nie wpływa na średnią. Opinie oczekujące wygasają po 30 dniach.
3. Zachowaj wiadomość po publikacji. Ten sam link pozwala usunąć opublikowany wpis. Każdy posiadacz linku może zdecydować o tej jednej opinii. Nie przekazuj go klientowi. Po odświeżeniu podglądu otwórz link z wiadomości ponownie.

## Hosting i kopie

Katalog publiczny to www. PHP potrzebuje rozszerzenia PDO SQLite oraz uprawnień do utworzenia katalogu acre-private obok www. Można utworzyć go wcześniej z uprawnieniami 0700. Katalog musi być poza zasięgiem serwera WWW. Zawiera bazę reviews.sqlite, której nie wysyła się do GitHub. Uwzględnij ją w prywatnych kopiach zapasowych. Wysyłka korzysta z funkcji mail() jak formularz wyceny.

Limit to trzy poprawnie wypełnione zgłoszenia na godzinę z jednego adresu IP i 60 łącznie. Serwer usuwa wygasłe wpisy przy kolejnym żądaniu. Jeżeli serwer odrzuci wysyłkę powiadomienia, opinia zostanie usunięta. Przyjęcie przez serwer pocztowy nie gwarantuje dostarczenia. Sprawdź też spam. W razie utraty linku nie można odtworzyć go z bazy.

## Weryfikacja

Polecenia uruchom w katalogu strony.

```sh
php -l reviews.php
node .github/test-reviews-api.cjs
node .github/test-reviews.cjs
```

Pierwszy test integracyjny wymaga PHP 8 CLI z PDO SQLite i Node.js. Tworzy tymczasową bazę oraz przechwytuje pocztę. Uruchamia się także przed wysyłką plików do OVH. Test interfejsu korzysta z Playwright i Chrome oraz symulowanych odpowiedzi API.

Po wdrożeniu sprawdź dostarczenie powiadomienia na prawdziwą skrzynkę. Testowe zgłoszenie odrzuć w podglądzie, aby nie wpłynęło na publiczną ocenę.
