on run
  try
    tell application "System Events"
      set frontProcess to first application process whose frontmost is true
      set el to value of attribute "AXFocusedUIElement" of frontProcess
      if exists attribute "AXSubrole" of el then
        if (value of attribute "AXSubrole" of el) is "AXSecureTextField" then return ""
      end if
      set selectedValue to value of attribute "AXSelectedText" of el
      if selectedValue is missing value then return ""
      if (count of selectedValue) > 12000 then return ""
      if (first application process whose frontmost is true) is not frontProcess then return ""
      return selectedValue
    end tell
  on error
    return ""
  end try
end run
