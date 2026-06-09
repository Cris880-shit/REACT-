package com.attendance.common.dto;

public class ApiResult<T> {
  private boolean success;
  private String message;
  private T data;

  public static <T> ApiResult<T> ok(T data) {
    ApiResult<T> r = new ApiResult<>();
    r.success = true;
    r.data = data;
    return r;
  }

  public static <T> ApiResult<T> ok(String message, T data) {
    ApiResult<T> r = ok(data);
    r.message = message;
    return r;
  }

  public static <T> ApiResult<T> fail(String message) {
    ApiResult<T> r = new ApiResult<>();
    r.success = false;
    r.message = message;
    return r;
  }

  public boolean isSuccess() {
    return success;
  }

  public String getMessage() {
    return message;
  }

  public T getData() {
    return data;
  }

  public void setSuccess(boolean success) {
    this.success = success;
  }

  public void setMessage(String message) {
    this.message = message;
  }

  public void setData(T data) {
    this.data = data;
  }
}
