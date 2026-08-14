-- Rasmiy manbalar (IIV fotoradar ro'yxati) uchun barqaror tashqi kalit.
--
-- OSM yozuvlari (osm_type, osm_id) bo'yicha unikal edi. Rasmiy to'plamda
-- OSM ID yo'q, shuning uchun manba + o'z identifikatori bo'yicha unikal kalit
-- kerak: importni qayta ishga tushirganda dublikat paydo bo'lmasin.

ALTER TABLE cameras ADD COLUMN external_id TEXT;

COMMENT ON COLUMN cameras.external_id IS
    'Manba ichidagi barqaror identifikator. Masalan: uz-ivo:41.311081,69.240562';

CREATE UNIQUE INDEX cameras_external_uniq
    ON cameras (source, external_id)
    WHERE external_id IS NOT NULL;
