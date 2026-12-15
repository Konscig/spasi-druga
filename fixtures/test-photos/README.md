# Тестовые фото

Фото владельца проекта для проверки сценария «Дружба с лотком» и ревью. Исходные HEIC-файлы переформатированы в JPEG, повёрнуты по EXIF и очищены от метаданных (EXIF/устройство/дата). Файлы лежат в репозитории только как тестовые данные; в реальном профиле они не используются.

| Файл | Исходник | Что должно выделиться | Ожидаемый ярлык |
| --- | --- | --- | --- |
| `litter-next-to-food.jpg` | `IMG_2943.HEIC` | Лоток стоит рядом с мисками еды и воды | **Плохо** |
| `litter-used-urine.jpg` | `IMG_2942.HEIC` | Кошка пописяла в лоток — это хороший признак; подсветка и вопрос-квиз про частоту уборки | **Отлично! + квиз** |
| `litter-cramped-bathroom.jpg` | `IMG_2944.HEIC` | Лоток в тесном углу между стиральной машиной, туалетом и хозинвентарём | **Внимание** |

Машиночитаемые ожидания, нормализованные координаты подсветки (в процентах от ширины/высоты кадра) и ссылки на источники — в [`manifest.json`](manifest.json). Приложение показывает этот разбор в разделе «Ревью» как демонстрацию тестовых фото; реальный ИИ при этом не вызывается.

Обоснование рекомендаций — в [`docs/evidence-base.md`](../../docs/evidence-base.md):
- [AAFP/ISFM Guidelines for Diagnosing and Solving House-Soiling Behavior in Cats, 2014](https://pmc.ncbi.nlm.nih.gov/articles/PMC11148882/)
- [AAFP/ISFM Feline Environmental Needs Guidelines, 2013](https://pmc.ncbi.nlm.nih.gov/articles/PMC11383066/)
- [Cornell Feline Health Center: Feline Behavior Problems — House Soiling](https://www.vet.cornell.edu/departments-centers-and-institutes/cornell-feline-health-center/health-information/feline-health-topics/feline-behavior-problems-house-soiling)
