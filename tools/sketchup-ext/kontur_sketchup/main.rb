# encoding: UTF-8
# KONTUR ▶ на сайт. SketchUp 2023 и новее: окно сайта внутри SketchUp (вход один раз), модель
# выгружается в COLLADA (.dae) с текстурами и передаётся странице кусками base64 — сайт сам
# переводит её в свой формат (js/sketchup.js) и сохраняет в «Мои работы».
# Старые SketchUp (встроенный браузер без import map): выгрузка в «Документы\KONTUR\SketchUp»,
# открывается папка и сайт — файл перетаскивают в «Мои работы → Из SketchUp».
require 'sketchup.rb'
require 'json'
require 'fileutils'
require 'tmpdir'
require 'digest/md5'

module Kontur
  module SketchupExport
    SITE = 'https://kontur-3d.asia/'.freeze
    CHUNK = 512 * 1024
    # Вход на сайт: окно SketchUp забывает его при закрытии программы, поэтому refresh-токен
    # хранится здесь (свой, не общий с Базисом: один токен нельзя расходовать двум программам).
    SESSION_FILE = File.join(ENV['APPDATA'] || Dir.home, 'BazisQR', 'sketchup_session.txt')

    def self.read_session
      File.exist?(SESSION_FILE) ? File.read(SESSION_FILE, :encoding => 'UTF-8') : ''
    rescue
      ''
    end

    def self.write_session(json)
      j = JSON.parse(json.to_s)
      return unless j.is_a?(Hash) && j['refresh'].is_a?(String) && !j['refresh'].empty?
      FileUtils.mkdir_p(File.dirname(SESSION_FILE))
      File.write(SESSION_FILE, { 'refresh' => j['refresh'] }.to_json)
    rescue
      nil
    end

    def self.model_name
      m = Sketchup.active_model
      t = m.title.to_s.strip
      t = File.basename(m.path.to_s, '.skp') if t.empty? && !m.path.to_s.empty?
      t = 'Модель SketchUp' if t.empty?
      t.gsub(/[\\\/:*?"<>|]/, '_')
    end

    # Ключ модели для сайта: по нему сайт решает, обновить свою прошлую модель или завести новую.
    # Сохранённый файл — ключ от пути к нему (повторная выгрузка того же файла обновляет его модель,
    # «Сохранить как» под другим именем — новая модель). Несохранённая модель — свой случайный ключ
    # на время работы SketchUp (раньше все несохранённые шли под именем «Модель SketchUp» и
    # перезаписывали одна другую).
    @keys = {}
    def self.model_key
      m = Sketchup.active_model
      path = m.path.to_s
      unless path.empty?
        h = (Digest::MD5.hexdigest(path.downcase.tr('\\', '/')) rescue path.downcase.sum.to_s(16))
        return 'f' + h[0, 12]
      end
      @keys[m.object_id] ||= 'n' + Time.now.to_i.to_s(36) + format('%06x', rand(0x1000000))
    end

    # Выгрузить модель в папку dir как model.dae (+ папка model\ с текстурами). Возвращает путь или nil.
    def self.export_dae(dir)
      FileUtils.rm_rf(dir) if File.directory?(dir)
      FileUtils.mkdir_p(dir)
      path = File.join(dir, 'model.dae')
      opts = {
        :triangulated_faces => true, :doublesided_faces => false, :edges => false,
        :author_attribution => false, :texture_maps => true, :selectionset_only => false,
        :preserve_instancing => true, :hidden_geometry => false
      }
      ok = Sketchup.active_model.export(path, opts)
      ok && File.exist?(path) ? path : nil
    end

    def self.temp_dir
      File.join(ENV['TEMP'] || ENV['TMP'] || Dir.tmpdir, 'KONTUR_skp')
    end

    def self.send_model(dlg)
      name = model_name
      path = export_dae(temp_dir)
      unless path
        dlg.execute_script("window.konturSkp && konturSkp.fail(#{'Не удалось выгрузить модель (COLLADA).'.to_json})")
        return
      end
      files = [[path, name + '.dae']]
      Dir.glob(File.join(temp_dir, '**', '*')).each do |f|
        next if File.directory?(f) || f == path
        files << [f, File.basename(f)] if f =~ /\.(jpe?g|png|bmp|gif|webp|tga)\z/i
      end
      files.each do |f, nm|
        b64 = [File.binread(f)].pack('m0')
        n = [(b64.length + CHUNK - 1) / CHUNK, 1].max
        n.times do |i|
          part = b64[i * CHUNK, CHUNK] || ''
          dlg.execute_script("konturSkp.put(#{nm.to_json}, '#{part}', #{i == n - 1})")
        end
      end
      dlg.execute_script("konturSkp.done(#{files.length}, #{model_key.to_json})")
    rescue => e
      dlg.execute_script("window.konturSkp && konturSkp.fail(#{e.message.to_s.to_json})") rescue nil
    end

    def self.upload
      if Sketchup.active_model.entities.length == 0
        UI.messagebox('Модель пустая — нечего отправлять.')
        return
      end
      if Sketchup.version.to_i < 23
        upload_old
        return
      end
      @dlg.close if @dlg && @dlg.visible?
      @dlg = UI::HtmlDialog.new(
        :dialog_title => 'KONTUR — ' + model_name, :preferences_key => 'kontur_sketchup',
        :scrollable => true, :resizable => true, :width => 1200, :height => 800,
        :style => UI::HtmlDialog::STYLE_DIALOG
      )
      dlg = @dlg
      dlg.add_action_callback('ready') { |_ctx| UI.start_timer(0.1, false) { send_model(dlg) } }
      dlg.add_action_callback('session') { |_ctx| dlg.execute_script("konturSkp.session(#{read_session.to_json})") }
      dlg.add_action_callback('save_session') { |_ctx, json| write_session(json) }
      dlg.set_url(SITE + '?skp=1')
      dlg.show
    end

    def self.upload_old
      dir = File.join(ENV['USERPROFILE'] || Dir.home, 'Documents', 'KONTUR', 'SketchUp')
      FileUtils.mkdir_p(dir)
      path = File.join(dir, model_name + '.dae')
      ok = Sketchup.active_model.export(path, :triangulated_faces => true, :edges => false, :texture_maps => true, :selectionset_only => false, :preserve_instancing => true)
      unless ok
        UI.messagebox('Не удалось выгрузить модель (COLLADA).')
        return
      end
      UI.openURL('file:///' + dir.tr('\\', '/'))
      UI.openURL(SITE + '?my=1')
      UI.messagebox("Модель выгружена в папку\n#{dir}\n\nНа сайте: «Мои работы» → «Из SketchUp» и перетащите файл #{File.basename(path)} вместе с папкой текстур.")
    end

    unless file_loaded?(__FILE__)
      cmd = UI::Command.new('KONTUR ▶ на сайт') { upload }
      icons = File.join(File.dirname(__FILE__), 'icons')
      cmd.small_icon = File.join(icons, 'kontur_24.png')
      cmd.large_icon = File.join(icons, 'kontur_32.png')
      cmd.tooltip = 'KONTUR ▶ на сайт'
      cmd.status_bar_text = 'Отправить модель на сайт KONTUR: 3D, детали, ссылки и QR для клиентов'
      UI.menu('Extensions').add_item(cmd)
      tb = UI::Toolbar.new('KONTUR')
      tb.add_item(cmd)
      tb.restore
      tb.show if tb.get_last_state != TB_HIDDEN
      file_loaded(__FILE__)
    end
  end
end
