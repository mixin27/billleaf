Pod::Spec.new do |s|
  s.name           = 'RunningTimer'
  s.version        = '1.0.0'
  s.summary        = 'The running timer as a Live Activity'
  s.description    = 'Starts, updates and ends the running-timer Live Activity'
  s.license        = 'UNLICENSED'
  s.author         = 'Billleaf'
  s.homepage       = 'https://billleaf.com'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = "**/*.{h,m,swift}"
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
