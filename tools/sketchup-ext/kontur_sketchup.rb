# encoding: UTF-8
# KONTUR для SketchUp: кнопка «KONTUR ▶ на сайт» — модель в «Мои работы» на https://kontur-3d.asia
require 'sketchup.rb'
require 'extensions.rb'

module Kontur
  module SketchupExport
    unless file_loaded?(__FILE__)
      ex = SketchupExtension.new('KONTUR — на сайт', 'kontur_sketchup/main')
      ex.description = 'Одна кнопка: модель SketchUp в 3D на сайте KONTUR (детали, цвета, текстуры, ссылки и QR для клиентов).'
      ex.version = '1.0.0'
      ex.creator = 'KONTUR'
      ex.copyright = 'KONTUR'
      Sketchup.register_extension(ex, true)
      file_loaded(__FILE__)
    end
  end
end
